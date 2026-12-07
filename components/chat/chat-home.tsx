"use client";

import { useEffect, useRef, useState } from "react";
import { TopBar } from "@/components/chat/top-bar";
import { Composer } from "@/components/chat/composer";
import { MessageView } from "@/components/chat/message-view";
import type { ChatEnvelope } from "@/lib/ai/types";
import { cn } from "@/lib/utils";

type Entry =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; env: ChatEnvelope; failed?: boolean };

let seq = 0;
const nextId = () => `m${++seq}-${Date.now()}`;

export function ChatHome({ databaseFile }: { databaseFile: string }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [retryOf, setRetryOf] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const empty = entries.length === 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [entries.length, busy]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setRetryOf(null);
    const userEntry: Entry = { id: nextId(), role: "user", text: q };
    const history = [...entries, userEntry]
      .filter(
        (e): e is Exclude<Entry, { failed: boolean }> =>
          !("failed" in e && e.failed),
      )
      .slice(-10)
      .map((e) => ({
        role: e.role,
        content: e.role === "assistant" ? e.env.text : e.text,
      }));
    setEntries((prev) => [...prev, userEntry]);

    try {
      let url = "/api/chat?format=json";
      console.log(location.origin, url, "view rl");
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history }),
      });
      const contentType = res.headers.get("content-type") ?? "";
      const responseText = await res.text();
      let payload: unknown;
      try {
        payload = JSON.parse(responseText);
      } catch {
        console.error("[chat] response was not valid JSON", {
          status: res.status,
          contentType,
          bodyLength: responseText.length,
        });
        throw new Error(
          `expected JSON response (received ${contentType || "unknown content type"})`,
        );
      }

      const result =
        payload && typeof payload === "object"
          ? (payload as Record<string, unknown>)
          : null;
      console.debug("[chat] response received", {
        status: res.status,
        contentType,
        keys: result ? Object.keys(result) : [],
        hasPipelineError: typeof result?.error === "string",
      });
      if (!res.ok) {
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : `request failed (${res.status})`,
        );
      }
      if (typeof result?.error === "string") {
        throw new Error(result.error);
      }
      if (!result || typeof result.answer !== "string") {
        console.error("[chat] unexpected response shape", {
          keys: result ? Object.keys(result) : [],
        });
        throw new Error("response did not include an answer");
      }
      if (
        typeof result.sql === "string" &&
        (typeof result.rowCount !== "number" ||
          !Number.isInteger(result.rowCount) ||
          result.rowCount < 0)
      ) {
        throw new Error("response did not include a valid query row count");
      }

      const columns = Array.isArray(result.columns)
        ? result.columns
            .filter((column): column is string => typeof column === "string")
            .slice(0, 8)
        : [];
      const rows = Array.isArray(result.rows)
        ? result.rows
            .filter((row): row is unknown[] => Array.isArray(row))
            .slice(0, 30)
            .map((row) =>
              row
                .slice(0, columns.length)
                .map((value) => (value == null ? "" : String(value))),
            )
        : [];
      const env: ChatEnvelope = {
        text: result.answer,
        blocks:
          columns.length > 0 && rows.length > 0
            ? [{ kind: "table", columns, rows }]
            : [],
        meta: {
          mode: "model",
          provenance:
            typeof result.sql === "string" && typeof result.rowCount === "number"
              ? { files: [databaseFile], rows: result.rowCount, scrapedOn: [], sourceKind: "sqlite" }
              : undefined,
        },
      };
      setEntries((prev) => [...prev, { id: nextId(), role: "assistant", env }]);
    } catch (err) {
      console.error("[chat] request failed", err);
      setRetryOf(userEntry.id);
      setEntries((prev) => [
        ...prev,
        {
          id: nextId(),
          role: "assistant",
          failed: true,
          env: {
            text: `Could not get an answer (${err instanceof Error ? err.message : "network error"}).`,
            blocks: [],
            meta: {
              mode: "rules",
            },
          },
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  const composer = (
    <Composer
      onSend={(question) => void ask(question)}
      busy={busy}
      autoFocus={!empty}
    />
  );

  return (
    <div className="flex h-dvh flex-col">
      <TopBar />
      <main className="relative flex min-h-0 flex-1 flex-col">
        {empty ? (
          <div className="flex flex-1 items-center justify-center px-4 pb-16">
            <div className="w-full max-w-xl">
              <div className="mb-6 text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-strong">
                  Climate-financed water projects
                </p>
                <h1 className="mt-2 font-display text-[22px] font-semibold tracking-tight text-foreground">
                  Ask the data
                </h1>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                  Ask about water and sanitation project records. Verify findings
                  against their original sources.
                </p>
              </div>
              {composer}
              <p className="mt-3 text-center text-[11px] leading-relaxed text-muted-foreground">
                SQLite database: {databaseFile}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
              <div className="mx-auto flex max-w-3xl flex-col gap-7 px-4 py-8 sm:px-6">
                {entries.map((e) => (
                  <div
                    key={e.id}
                    className={cn(
                      "flex flex-col",
                      e.role === "user" && "items-end",
                    )}
                  >
                    {e.role === "user" ? (
                      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-muted px-4 py-2.5 text-[15px] leading-relaxed text-foreground">
                        {e.text}
                      </div>
                    ) : (
                      <div className="w-full">
                        <MessageView env={e.env} failed={e.failed} />
                        {e.failed && retryOf && (
                          <button
                            type="button"
                            onClick={() => {
                              const found = entries.find(
                                (x) => x.id === retryOf,
                              );
                              const q =
                                found && found.role === "user"
                                  ? found.text
                                  : undefined;
                              if (q) void ask(q);
                            }}
                            className="mt-2 text-xs font-medium text-primary hover:underline"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {busy && (
                  <div
                    aria-label="Analysing"
                    className="flex items-center gap-1.5 pl-1"
                  >
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:0ms]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:120ms]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:240ms]" />
                  </div>
                )}
              </div>
            </div>
            <div className="shrink-0 border-t border-border/60 bg-background/95 px-4 pb-4 pt-3 sm:px-6">
              <div className="mx-auto w-full max-w-3xl">{composer}</div>
              <p className="mx-auto mt-2 hidden max-w-3xl text-[10px] text-muted-foreground/80 sm:block">
                Enter to send, Shift+Enter for a new line. Check findings against
                original sources.
              </p>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
