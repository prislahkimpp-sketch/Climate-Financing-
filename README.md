# Water & Climate Finance Tracker

Newsroom-investigation MVP by **Green Climate Network** (AI in the newsroom fellowship): tracking climate
financing for water and sanitation projects serving informal settlements in Nairobi County, Kenya.

The tool loads project datasets produced by the team's scraper (CSV in `data/`), keeps per-record provenance
(source URL, scrape date, file, row), applies an automated oversight pass, and lets a reporter interrogate the
data — in plain language — to find where money isn't reaching the ground.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

Production: `npm run build && npm start`.

Node >= 18 required. There is no database — the data lives in `data/` as CSVs.

## How it works

| Layer | Location | Notes |
| --- | --- | --- |
| Scraper output | `data/*.csv` | Drop new scrape runs in as CSV; refresh the page. Any unknown columns are kept verbatim on the row. |
| Canonical row model + CSV parsing | `lib/data/types.ts`, `lib/data/load.ts` | Known headers (e.g. `Project Name`, `Allocated Amount`) map to typed fields; everything else survives in `row.raw`. |
| Oversight rules engine | `lib/data/rules.ts` | Deterministic, explainable flags: no public financing figure, re-scraped records with conflicting figures, closed-without-evidence, no public timeline, climate-risk-without-adaptation, classification errors. |
| Dataset stats, findings, digest | `lib/data/stats.ts` | KPIs, cross-record findings, and the compact digest that grounds the AI. |
| Bundle | `lib/data/bundle.ts` | One server-side composition of dataset + flags + stats + digest, cached per file signature. |
| Chat API | `app/api/chat/route.ts` | Server-only; never exposes the digest to the browser. |
| Model client + prompts/fallback | `lib/ai/client.ts`, `lib/ai/answers.ts` | OpenAI-compatible; offline rules answers when no model is configured. |
| Pages | `app/page.tsx`, `app/projects/`, `app/projects/[id]/`, `app/method/` | Overview, project list, project detail, method & sources. |
| App config | `lib/site.ts` | Product name/context — rename the tool by editing this one file. |

## Connecting the fine-tuned model

Copy `.env.example` to `.env` and set:

```
AI_BASE_URL=https://your-host/v1
AI_API_KEY=your-api-key-here
AI_MODEL=your-fine-tuned-model-name
```

Any OpenAI-compatible `chat/completions` endpoint works (RouteLLM, Abacus.AI-hosted models, etc.). With these
set, chat answers and analysis come from the model, grounded in the dataset digest; if the endpoint fails, the
server answers from the offline rules engine instead — the demo never hangs. Without them, the app runs fully
on the rules engine and badges say so.

### Prompt engineering

The model conversation is assembled from three layers, all in `lib/ai/prompts/`:

1. **System prompt** (`system-prompts.ts`) — persona + mission. Four initial assets: `investigator`
   (default), `anomaly-scan`, `story-leads`, `explainer`. Switch with `AI_SYSTEM_PROMPT=<id>`.
2. **Output contract** (same file, `OUTPUT_CONTRACT`) — appended to every system prompt; forces the strict
   JSON envelope (`text` + validated `table`/`chart` blocks) that the chat UI renders.
3. **User prompt template** (`user-prompts.ts`) — the final user turn; `{{question}}` is replaced by the
   typed question. Four initial templates (`chat` default, `scan`, `leads`, `explain`), each mapped to its
   system prompt. Switch with `AI_USER_PROMPT=<id>`.

The live dataset digest is appended server-side on every request (never sent to the browser). Review, copy
and see the active selection at `/prompts`.

### Prompt engineering

The model conversation is assembled from three layers, all in `lib/ai/prompts/`:

1. **System prompt** (`system-prompts.ts`) — persona + mission. Four initial assets: `investigator`
   (default), `anomaly-scan`, `story-leads`, `explainer`. Switch with `AI_SYSTEM_PROMPT=<id>`.
2. **Output contract** (same file, `OUTPUT_CONTRACT`) — appended to every system prompt; forces the strict
   JSON envelope (`text` + validated `table`/`chart` blocks) that the chat UI renders.
3. **User prompt template** (`user-prompts.ts`) — the final user turn; `{{question}}` is replaced by the
   typed question. Four initial templates (`chat` default, `scan`, `leads`, `explain`), each mapped to its
   system prompt. Switch with `AI_USER_PROMPT=<id>`.

The live dataset digest is appended server-side on every request (never sent to the browser). Review, copy
and see the active selection at `/prompts`.

## Status

MVP prototype with sample scraper datasets. Flags and findings are investigative *signals* requiring
verification against primary documents (Kenya's Access to Information Act, 2016, supports such requests) —
not verdicts. Figures are as published by each source page; "not disclosed" means absent from the scraped
page, not zero.
