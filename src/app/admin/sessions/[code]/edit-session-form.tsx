"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { InfoTip } from "@/components/info-tip";
import { toLinkName } from "@/lib/link-name";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_ANALYSIS_PROMPT,
  DEFAULT_ANALYSIS_SYSTEM,
} from "@/lib/prompts/analysis";
import {
  DEFAULT_MECHANICS,
  DEFAULT_PACING,
  DEFAULT_PERSPECTIVES_INSTRUCTIONS,
  DEFAULT_TASK_FRAMING,
} from "@/lib/prompts/facilitator";
import { GroupResultsCheckbox } from "@/app/admin/create-session-form";
import { DEFAULT_SUMMARY_PROMPT } from "@/lib/prompts/summary";

type PromptOverrides = {
  taskFraming: string;
  mechanics: string;
  pacing: string;
  perspectivesInstructions: string;
  analysisSystem: string;
  analysisPrompt: string;
  summarySystem: string;
  summaryPrompt: string;
};

type PromptFieldKey = keyof PromptOverrides;

type PromptFieldSpec = {
  key: PromptFieldKey;
  label: string;
  description: string;
  defaultValue: string;
  placeholders?: readonly string[];
  rows: number;
  // Maps the client-side key to the body field the PATCH route expects.
  bodyField:
    | "prompt_task_framing"
    | "prompt_mechanics"
    | "prompt_pacing"
    | "prompt_perspectives_instructions"
    | "prompt_analysis_system"
    | "prompt_analysis_prompt"
    | "prompt_summary_system"
    | "prompt_summary_prompt";
};

// Summary focus (prompt_summary_system) is its own field above, as on the
// create form, so it isn't in this list.
const PROMPT_FIELDS: PromptFieldSpec[] = [
  {
    key: "taskFraming",
    label: "Facilitator · task framing",
    description: "Opening role statement for the facilitator AI.",
    defaultValue: DEFAULT_TASK_FRAMING,
    rows: 5,
    bodyField: "prompt_task_framing",
  },
  {
    key: "mechanics",
    label: "Facilitator · mechanics",
    description:
      "The 77-line methodology block (YOUR APPROACH, TONE, WHAT NOT TO DO, STRUCTURE, [READY_TO_SHARE] semantics).",
    defaultValue: DEFAULT_MECHANICS,
    rows: 16,
    bodyField: "prompt_mechanics",
  },
  {
    key: "pacing",
    label: "Facilitator · pacing",
    description: "Target conversation length and shape.",
    defaultValue: DEFAULT_PACING,
    rows: 4,
    bodyField: "prompt_pacing",
  },
  {
    key: "perspectivesInstructions",
    label: "Facilitator · perspectives template",
    description:
      "Wraps the dynamic list of themes from other participants. Must keep the {PERSPECTIVES_LIST} placeholder.",
    defaultValue: DEFAULT_PERSPECTIVES_INSTRUCTIONS,
    placeholders: ["{PERSPECTIVES_LIST}"],
    rows: 10,
    bodyField: "prompt_perspectives_instructions",
  },
  {
    key: "analysisSystem",
    label: "Analyze · system prompt",
    description: "System message for the extract+cluster pass.",
    defaultValue: DEFAULT_ANALYSIS_SYSTEM,
    rows: 4,
    bodyField: "prompt_analysis_system",
  },
  {
    key: "analysisPrompt",
    label: "Analyze · user prompt template",
    description:
      "The full extraction + theme-weaving prompt. Must keep {TOPIC}, {THEMES_BLOCK}, and {TRANSCRIPT} placeholders.",
    defaultValue: DEFAULT_ANALYSIS_PROMPT,
    placeholders: ["{TOPIC}", "{THEMES_BLOCK}", "{TRANSCRIPT}"],
    rows: 18,
    bodyField: "prompt_analysis_prompt",
  },
  {
    key: "summaryPrompt",
    label: "Summarize · user prompt template",
    description:
      "The synthesis prompt. Must keep {TOPIC}, {THEMES_BLOCK}, and {SAMPLES_BLOCK} placeholders.",
    defaultValue: DEFAULT_SUMMARY_PROMPT,
    placeholders: ["{TOPIC}", "{THEMES_BLOCK}", "{SAMPLES_BLOCK}"],
    rows: 14,
    bodyField: "prompt_summary_prompt",
  },
];

export default function EditSessionForm({
  code,
  initialTopic,
  initialTopicEs,
  initialIntroMessage,
  initialIntroMessageEs,
  initialContext,
  initialInstructions,
  initialGroupResults,
  initialPromptOverrides,
}: {
  code: string;
  initialTopic: string;
  initialTopicEs: string;
  initialIntroMessage: string;
  initialIntroMessageEs: string;
  initialContext: string;
  initialInstructions: string;
  initialGroupResults: boolean;
  initialPromptOverrides: PromptOverrides;
}) {
  const router = useRouter();
  const [newCode, setNewCode] = useState(code);
  const [topic, setTopic] = useState(initialTopic);
  const [introMessage, setIntroMessage] = useState(initialIntroMessage);
  // Spanish is normally written by the auto-translation. These are only sent
  // when edited by hand — sending them pins the value against overwriting.
  const [topicEs, setTopicEs] = useState(initialTopicEs);
  const [introMessageEs, setIntroMessageEs] = useState(initialIntroMessageEs);
  const [context, setContext] = useState(initialContext);
  const [instructions, setInstructions] = useState(initialInstructions);
  const [groupResults, setGroupResults] = useState(initialGroupResults);
  const [promptOverrides, setPromptOverrides] =
    useState<PromptOverrides>(initialPromptOverrides);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const promptsDirty = PROMPT_FIELDS.some(
    (f) => promptOverrides[f.key] !== initialPromptOverrides[f.key],
  );
  const summaryFocus = promptOverrides.summarySystem;
  const codeChanged = newCode !== code;
  const dirty =
    codeChanged ||
    topic !== initialTopic ||
    introMessage !== initialIntroMessage ||
    topicEs !== initialTopicEs ||
    introMessageEs !== initialIntroMessageEs ||
    context !== initialContext ||
    instructions !== initialInstructions ||
    groupResults !== initialGroupResults ||
    summaryFocus !== initialPromptOverrides.summarySystem ||
    promptsDirty;

  const updateOverride = (key: PromptFieldKey, value: string) => {
    setPromptOverrides((prev) => ({ ...prev, [key]: value }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Client-side placeholder check so the round-trip isn't wasted.
    for (const f of PROMPT_FIELDS) {
      const value = promptOverrides[f.key].trim();
      if (!value || !f.placeholders) continue;
      const missing = f.placeholders.filter((p) => !value.includes(p));
      if (missing.length) {
        setError(`${f.label}: missing placeholder(s) ${missing.join(", ")}`);
        return;
      }
    }

    if (codeChanged && !newCode.trim()) {
      setError("Link name cannot be empty.");
      return;
    }

    setBusy(true);
    const body: Record<string, unknown> = {
      code: newCode,
      topic,
      intro_message: introMessage,
      context,
      instructions,
      group_results: groupResults,
    };
    for (const f of PROMPT_FIELDS) {
      body[f.bodyField] = promptOverrides[f.key];
    }
    body.prompt_summary_system = summaryFocus;

    // Only send the Spanish when it was actually hand-edited. Sending it on
    // every save would pin it permanently and the auto-translation would never
    // run again after the first edit to a session.
    if (topicEs !== initialTopicEs) body.topic_es = topicEs;
    if (introMessageEs !== initialIntroMessageEs) {
      body.intro_message_es = introMessageEs;
    }

    const res = await fetch(`/api/admin/sessions/${code}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) {
      setError(await res.text());
      return;
    }
    setSavedAt(Date.now());

    // The code is the route segment, so a rename has to move the page with it.
    if (codeChanged) {
      router.replace(`/admin/sessions/${newCode}/settings`);
      return;
    }
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border bg-card p-4">
      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <label className="text-xs font-medium" htmlFor="code">
            Link name
          </label>
          <InfoTip label="About the link name">
            Lowercase, no spaces. The join link is /s/{newCode || "…"}
          </InfoTip>
        </div>
        <input
          id="code"
          value={newCode}
          onChange={(e) =>
            setNewCode(toLinkName(e.target.value))
          }
          required
          className="w-full rounded-md border bg-background px-3 py-2 font-mono text-sm"
        />
        {codeChanged && (
          <p className="text-xs text-amber-700">
            Renaming from <code className="font-mono">{code}</code>. Participants
            and their answers move with it, but any link or QR code pointing at{" "}
            <code className="font-mono">/s/{code}</code> will stop working.
          </p>
        )}
      </div>

      <div className="space-y-1">
        <label className="text-xs font-medium" htmlFor="topic">
          Question people are asked
        </label>
        <input
          id="topic"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          required
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <label className="text-xs font-medium" htmlFor="topic-es">
            Question · Español
          </label>
          <InfoTip label="About the Spanish question">
            Translated for you after you save. Edit it to use your own wording.
          </InfoTip>
        </div>
        <input
          id="topic-es"
          value={topicEs}
          onChange={(e) => setTopicEs(e.target.value)}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <label className="text-xs font-medium" htmlFor="intro">
            Intro message
          </label>
          <InfoTip label="About the intro message">
            Shown as the first message in the chat. Leave blank for the default.
          </InfoTip>
        </div>
        <textarea
          id="intro"
          value={introMessage}
          onChange={(e) => setIntroMessage(e.target.value)}
          rows={3}
          placeholder="Optional"
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <label className="text-xs font-medium" htmlFor="intro-es">
            Intro message · Español
          </label>
          <InfoTip label="About the Spanish intro message">
            Translated for you after you save. Edit it to use your own wording.
          </InfoTip>
        </div>
        <textarea
          id="intro-es"
          value={introMessageEs}
          onChange={(e) => setIntroMessageEs(e.target.value)}
          rows={3}
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <label className="text-xs font-medium" htmlFor="context">
            Context
          </label>
          <InfoTip label="About context">
            Reference material for the facilitator AI. Not shown to the
            participant unless they ask.
          </InfoTip>
        </div>
        <textarea
          id="context"
          value={context}
          onChange={(e) => setContext(e.target.value)}
          rows={4}
          placeholder="Optional"
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <label className="text-xs font-medium" htmlFor="instructions">
            Instructions
          </label>
          <InfoTip label="About instructions">
            Added to the facilitator&apos;s prompt. Takes precedence over the
            global mechanics.
          </InfoTip>
        </div>
        <textarea
          id="instructions"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          rows={6}
          placeholder="Optional"
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>

      <GroupResultsCheckbox checked={groupResults} onChange={setGroupResults} />

      {groupResults && (
        <div className="space-y-1">
          <div className="flex items-center gap-1">
            <label className="text-xs font-medium" htmlFor="summary-focus">
              Summary focus
            </label>
            <InfoTip label="About summary focus">
              Guidance for the AI that writes the session summary. Leave blank for the default.
            </InfoTip>
          </div>
          <textarea
            id="summary-focus"
            value={summaryFocus}
            onChange={(e) => updateOverride("summarySystem", e.target.value)}
            rows={2}
            placeholder="Optional"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          />
        </div>
      )}

      <details className="rounded-md border bg-background/50">
        <summary className="flex cursor-pointer select-none items-center gap-1 px-3 py-2 text-xs font-medium">
          Prompt overrides
          <InfoTip label="About prompt overrides">
            Each block shows the prompt the AI gets for this session: the
            built-in default or a stored override. Edit takes over the text for
            this session when you save; Revert to default drops the override.
          </InfoTip>
          {promptsDirty && (
            <span className="ml-2 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-700">
              unsaved
            </span>
          )}
        </summary>
        <div className="space-y-3 border-t px-3 py-3">
          {PROMPT_FIELDS.map((f) => (
            <PromptOverrideField
              key={f.key}
              spec={f}
              value={promptOverrides[f.key]}
              initialValue={initialPromptOverrides[f.key]}
              onChange={(v) => updateOverride(f.key, v)}
            />
          ))}
        </div>
      </details>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy || !dirty}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
        {savedAt && !dirty && (
          <span className="text-xs text-muted-foreground">Saved.</span>
        )}
      </div>
    </form>
  );
}

function PromptOverrideField({
  spec,
  value,
  initialValue,
  onChange,
}: {
  spec: PromptFieldSpec;
  value: string;
  initialValue: string;
  onChange: (next: string) => void;
}) {
  // Local edit state — view-by-default, click Edit to switch to a textarea
  // that's pre-seeded with whatever the LLM is currently seeing (default
  // text when no override is stored). Saving the form persists the textarea
  // contents to the DB column, so editing a default-status field and then
  // saving promotes the displayed text into a stored override.
  const [editing, setEditing] = useState(false);
  const isCustom = value.trim().length > 0;
  const effectiveText = isCustom ? value : spec.defaultValue;
  const hadStoredOverride = initialValue.trim().length > 0;

  const startEdit = () => {
    if (!isCustom) onChange(spec.defaultValue);
    setEditing(true);
  };

  const cancelEdit = () => {
    onChange(initialValue);
    setEditing(false);
  };

  const revertToDefault = () => {
    onChange("");
    setEditing(false);
  };

  return (
    <details className="rounded border bg-background">
      <summary className="cursor-pointer select-none px-3 py-2 text-xs">
        <span className="font-medium">{spec.label}</span>
        <span
          className={
            "ml-2 rounded-full px-1.5 py-0.5 text-[10px] uppercase tracking-wide " +
            (isCustom
              ? "bg-[var(--accent)]/15 text-[var(--accent)]"
              : "bg-muted text-muted-foreground")
          }
        >
          {isCustom ? "custom" : "default"}
        </span>
        {editing && (
          <span className="ml-2 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-amber-700">
            editing
          </span>
        )}
      </summary>
      <div className="space-y-2 border-t px-3 py-2">
        <p className="text-xs text-muted-foreground">{spec.description}</p>
        {editing ? (
          <>
            <textarea
              value={value}
              onChange={(e) => onChange(e.target.value)}
              rows={spec.rows}
              className="w-full rounded-md border bg-background px-3 py-2 font-mono text-xs leading-relaxed"
              spellCheck={false}
              autoFocus
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={cancelEdit}
                className="rounded border bg-background px-2 py-1 text-[10px] uppercase tracking-wide hover:bg-accent"
              >
                Cancel
              </button>
              {hadStoredOverride && (
                <button
                  type="button"
                  onClick={revertToDefault}
                  className="rounded border bg-background px-2 py-1 text-[10px] uppercase tracking-wide hover:bg-accent"
                >
                  Revert to default
                </button>
              )}
              {spec.placeholders && (
                <span className="text-[10px] text-muted-foreground">
                  Required placeholders:{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono">
                    {spec.placeholders.join(" ")}
                  </code>
                </span>
              )}
            </div>
            <p className="text-[10px] text-muted-foreground">
              Changes are persisted when you click <b>Save changes</b> at the
              bottom of the form.
            </p>
          </>
        ) : (
          <>
            <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded border bg-muted/30 p-3 font-mono text-xs leading-relaxed">
              {effectiveText}
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={startEdit}
                className="rounded border bg-background px-2 py-1 text-[10px] uppercase tracking-wide hover:bg-accent"
              >
                Edit
              </button>
              {isCustom && (
                <button
                  type="button"
                  onClick={revertToDefault}
                  className="rounded border bg-background px-2 py-1 text-[10px] uppercase tracking-wide hover:bg-accent"
                >
                  Revert to default
                </button>
              )}
              {spec.placeholders && (
                <span className="text-[10px] text-muted-foreground">
                  Template placeholders:{" "}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono">
                    {spec.placeholders.join(" ")}
                  </code>
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </details>
  );
}
