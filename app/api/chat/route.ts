// Server-only: the chat endpoint.
//
// POST /api/chat
//   { question: string }
//
// Responds with a Server-Sent Event stream so the frontend can show pipeline
// progress and then the answer as it is written:
//
//   event: stage   data: {"stage":"generating_sql"}
//   event: sql     data: {"sql":"SELECT ..."}
//   event: token   data: {"token":"The total is "}
//   event: done    data: {"answer":"...","sql":"...","rowCount":12,...}
//   event: error   data: {"message":"..."}
//
// Pass `?format=json` to get a single JSON envelope instead of a stream.

import { runPipeline, type PipelineEvent } from "@/lib/ai/pipeline";
import { getSchema } from "@/lib/db/schema";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface ChatBody {
  question?: unknown;
}

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function POST(req: Request) {
  console.log("request arrived here.....");
  const format = new URL(req.url).searchParams.get("format");
  console.info("[api/chat] POST received", {
    contentType: req.headers.get("content-type"),
    format: format ?? "stream",
  });

  let body: ChatBody;
  console.log("[api/chat] POST body:");
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const question =
    typeof body.question === "string" ? body.question.trim() : "";
  if (question.length < 2 || question.length > 1000) {
    return Response.json(
      { error: "question must be 2–1000 characters" },
      { status: 400 },
    );
  }

  const wantsJson = format === "json";

  if (wantsJson) {
    const result = await runPipeline(question);
    console.info("[api/chat] pipeline completed", {
      rowCount: result.rowCount,
      noData: result.noData,
      conversational: result.conversational,
      unanswerable: result.unanswerable,
      hasError: Boolean(result.error),
    });
    return Response.json(result);
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(sse(event, data)));
      };

      try {
        const result = await runPipeline(question, {
          stream: true,
          onToken: (token) => send("token", { token }),
          onEvent: (e: PipelineEvent) => send("stage", e),
        });

        console.info("[api/chat] pipeline completed", {
          rowCount: result.rowCount,
          noData: result.noData,
          conversational: result.conversational,
          unanswerable: result.unanswerable,
          hasError: Boolean(result.error),
        });

        send("done", {
          answer: result.answer,
          sql: result.sql,
          columns: result.columns,
          rowCount: result.rowCount,
          noData: result.noData,
          conversational: result.conversational,
          unanswerable: result.unanswerable,
          error: result.error ?? null,
        });
      } catch (e) {
        send("error", { message: e instanceof Error ? e.message : String(e) });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

// GET /api/chat — reports the schema the backend is serving, useful for
// confirming the database and prompt are wired up.
export async function GET() {
  const schema = getSchema();
  return Response.json({
    tables: schema.tables.map((t) => ({
      name: t.name,
      rowCount: t.rowCount,
      columns: t.columns.map((c) => ({ name: c.name, type: c.type })),
    })),
  });
}
