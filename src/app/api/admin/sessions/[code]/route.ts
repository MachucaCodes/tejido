import { NextResponse } from "next/server";
import { after } from "next/server";

import { requireOrganizer } from "@/lib/admin-guard";
import {
  backfillSessionTranslation,
  staleSpanishFields,
} from "@/lib/translate-session";
import { ANALYSIS_PROMPT_PLACEHOLDERS } from "@/lib/prompts/analysis";
import { PERSPECTIVES_PLACEHOLDER } from "@/lib/prompts/facilitator";
import { SUMMARY_PROMPT_PLACEHOLDERS } from "@/lib/prompts/summary";
import { renameSession } from "@/lib/rename-session";
import { createAdmin } from "@/lib/supabase/admin";

type Body = {
  code?: string;
  topic?: string;
  intro_message?: string | null;
  // Pass either of these to hand-write the Spanish. Doing so pins it — the
  // auto-translation won't overwrite a value an admin set deliberately.
  topic_es?: string | null;
  intro_message_es?: string | null;
  context?: string | null;
  instructions?: string | null;
  status?: "open" | "closed";
  archived?: boolean;
  privacy?: "anonymous" | "connect";
  group_results?: boolean;
  prompt_task_framing?: string | null;
  prompt_mechanics?: string | null;
  prompt_pacing?: string | null;
  prompt_perspectives_instructions?: string | null;
  prompt_analysis_system?: string | null;
  prompt_analysis_prompt?: string | null;
  prompt_summary_system?: string | null;
  prompt_summary_prompt?: string | null;
};

// Plain-text overrides → trim, empty becomes null (falls back to default).
function normalizePlainOverride(v: unknown): string | null {
  const s = (v ?? "").toString().trim();
  return s || null;
}

// Template overrides → same trim, but if non-empty must contain every required
// placeholder, otherwise the silent .replace() no-op would strip topic/transcript
// data from the prompt without warning.
function normalizeTemplateOverride(
  v: unknown,
  requiredPlaceholders: readonly string[],
): { ok: true; value: string | null } | { ok: false; missing: string[] } {
  const s = (v ?? "").toString().trim();
  if (!s) return { ok: true, value: null };
  const missing = requiredPlaceholders.filter((p) => !s.includes(p));
  if (missing.length) return { ok: false, missing };
  return { ok: true, value: s };
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ code: string }> },
) {
  const guard = await requireOrganizer();
  if (!guard.ok) return new Response("unauthenticated", { status: 401 });

  const { code } = await params;

  // Admins can edit any session; everyone else only the ones they created.
  if (!guard.isAdmin) {
    const { data: owned } = await createAdmin()
      .from("sessions")
      .select("id")
      .eq("id", code)
      .eq("created_by", guard.user.id)
      .maybeSingle();
    if (!owned) return new Response("not your session", { status: 403 });
  }
  const body = (await req.json()) as Body;

  const update: Record<string, unknown> = {};
  if (typeof body.topic === "string") {
    const t = body.topic.trim();
    if (!t) return new Response("topic cannot be empty", { status: 400 });
    update.topic = t;
  }
  if ("intro_message" in body) {
    update.intro_message = normalizePlainOverride(body.intro_message);
  }
  if ("topic_es" in body) {
    update.topic_es = normalizePlainOverride(body.topic_es);
  }
  if ("intro_message_es" in body) {
    update.intro_message_es = normalizePlainOverride(body.intro_message_es);
  }
  if ("context" in body) {
    update.context = normalizePlainOverride(body.context);
  }
  if ("instructions" in body) {
    update.instructions = normalizePlainOverride(body.instructions);
  }
  if (body.status === "open" || body.status === "closed") {
    update.status = body.status;
  }
  if (body.privacy === "anonymous" || body.privacy === "connect") {
    // Admin-only: a connect session asks people to share their name with the
    // organizers, so it isn't something any self-serve organizer can switch on.
    if (!guard.isAdmin) return new Response("admins only", { status: 403 });
    update.privacy = body.privacy;
  }
  if (typeof body.group_results === "boolean") {
    update.group_results = body.group_results;
  }
  if (typeof body.archived === "boolean") {
    update.archived_at = body.archived ? new Date().toISOString() : null;
  }

  // Plain-text prompt overrides — no required placeholders.
  if ("prompt_task_framing" in body) {
    update.prompt_task_framing = normalizePlainOverride(body.prompt_task_framing);
  }
  if ("prompt_mechanics" in body) {
    update.prompt_mechanics = normalizePlainOverride(body.prompt_mechanics);
  }
  if ("prompt_pacing" in body) {
    update.prompt_pacing = normalizePlainOverride(body.prompt_pacing);
  }
  if ("prompt_analysis_system" in body) {
    update.prompt_analysis_system = normalizePlainOverride(body.prompt_analysis_system);
  }
  if ("prompt_summary_system" in body) {
    update.prompt_summary_system = normalizePlainOverride(body.prompt_summary_system);
  }

  // Template overrides — must preserve their placeholders or the silent
  // .replace() will leave the placeholder text in the prompt and strip the
  // data instead. Validate before persisting.
  const templateFields: Array<[
    keyof Body,
    string,
    readonly string[],
  ]> = [
    [
      "prompt_perspectives_instructions",
      "Perspectives instructions",
      [PERSPECTIVES_PLACEHOLDER],
    ],
    ["prompt_analysis_prompt", "Analysis prompt", ANALYSIS_PROMPT_PLACEHOLDERS],
    ["prompt_summary_prompt", "Summary prompt", SUMMARY_PROMPT_PLACEHOLDERS],
  ];
  for (const [field, label, placeholders] of templateFields) {
    if (!(field in body)) continue;
    const result = normalizeTemplateOverride(body[field], placeholders);
    if (!result.ok) {
      return new Response(
        `${label} is missing required placeholder(s): ${result.missing.join(", ")}`,
        { status: 400 },
      );
    }
    update[field] = result.value;
  }

  const newCode = typeof body.code === "string" ? body.code.trim() : code;
  const renaming = newCode !== code;

  if (Object.keys(update).length === 0 && !renaming) {
    return new Response("no fields to update", { status: 400 });
  }

  // Work out which Spanish columns this edit invalidates, and clear them in the
  // same write. Between the write and the backfill the room falls back to
  // English — never to a translation of copy that has since been replaced.
  let stale = { topic: false, intro_message: false };
  if (Object.keys(update).length > 0) {
    const admin = createAdmin();

    const { data: previous } = await admin
      .from("sessions")
      .select("topic, intro_message")
      .eq("id", code)
      .maybeSingle();

    if (previous) {
      stale = staleSpanishFields(
        previous,
        {
          topic: update.topic as string | undefined,
          intro_message: update.intro_message as string | null | undefined,
        },
        {
          topic_es: "topic_es" in body,
          intro_message_es: "intro_message_es" in body,
        },
      );
      if (stale.topic) update.topic_es = null;
      if (stale.intro_message) update.intro_message_es = null;
    }

    const { error } = await admin.from("sessions").update(update).eq("id", code);
    if (error) return new Response(error.message, { status: 400 });
  }

  // Rename last, so a rejected code (bad format, already taken) doesn't throw
  // away the other edits — they're already persisted under the old code.
  if (renaming) {
    const result = await renameSession(code, newCode);
    if (!result.ok) return new Response(result.error, { status: 400 });
  }

  // Keyed to newCode, not code — a rename in this same request has already
  // moved the row, so the old code no longer resolves.
  if (stale.topic || stale.intro_message) {
    after(() =>
      backfillSessionTranslation(
        newCode,
        {
          topic: update.topic as string | undefined,
          intro_message: update.intro_message as string | null | undefined,
        },
        stale,
      ),
    );
  }

  return NextResponse.json({ ok: true, code: newCode });
}
