import { requireOrganizer } from "@/lib/admin-guard";
import { getAnthropic, SESSION_BUILDER_MODEL } from "@/lib/anthropic";
import { logLlmCall } from "@/lib/observability";
import {
  PROPOSE_TOOL,
  SESSION_BUILDER_SYSTEM,
  toApiMessages,
  type BuilderMessage,
  type SessionDraft,
} from "@/lib/session-builder";

export const maxDuration = 60;

type Body = {
  messages: BuilderMessage[];
  // What the form holds now, including the organizer's edits.
  currentDraft?: SessionDraft | null;
};

export async function POST(req: Request) {
  const guard = await requireOrganizer();
  if (!guard.ok) return new Response("unauthenticated", { status: 401 });

  const { messages, currentDraft }: Body = await req.json();
  if (!messages?.length || messages.at(-1)?.role !== "user") {
    return new Response("last message must be from the user", { status: 400 });
  }

  const apiMessages = toApiMessages(messages, currentDraft ?? null);
  const started = Date.now();
  const stream = getAnthropic().messages.stream({
    model: SESSION_BUILDER_MODEL,
    max_tokens: 4000,
    system: SESSION_BUILDER_SYSTEM,
    tools: [PROPOSE_TOOL],
    messages: apiMessages,
  });
  // Saved so a builder chat can be read back later (it otherwise lives only
  // in the organizer's browser tab).
  const logBase = {
    kind: "session_builder" as const,
    model: SESSION_BUILDER_MODEL,
    system_prompt: SESSION_BUILDER_SYSTEM,
    request_messages: apiMessages,
    request_params: { max_tokens: 4000, organizer_id: guard.user.id },
  };

  // Newline-delimited JSON: {"text": "..."} chunks, then at most one
  // {"draft": {...}} when the model proposes a session.
  const encoder = new TextEncoder();
  const send = (c: ReadableStreamDefaultController<Uint8Array>, v: unknown) =>
    c.enqueue(encoder.encode(JSON.stringify(v) + "\n"));

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        stream.on("text", (text) => send(controller, { text }));
        const final = await stream.finalMessage();
        const draft = final.content.find(
          (b) => b.type === "tool_use" && b.name === PROPOSE_TOOL.name,
        );
        if (draft?.type === "tool_use") send(controller, { draft: draft.input });
        await logLlmCall({
          ...logBase,
          duration_ms: Date.now() - started,
          status: "success",
          raw_response: final,
          parsed_output: draft?.type === "tool_use" ? draft.input : null,
        });
      } catch (err) {
        console.error("[session-builder]", err);
        await logLlmCall({
          ...logBase,
          duration_ms: Date.now() - started,
          status: "error",
          error_message: err instanceof Error ? err.message : String(err),
        });
        send(controller, { error: "Something went wrong. Try again." });
      }
      controller.close();
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
