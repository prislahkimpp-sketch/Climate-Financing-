# Water & Climate Finance Tracker

Newsroom-investigation MVP by **Green Climate Network** (AI in the newsroom fellowship): tracking climate
financing for water and sanitation projects serving informal settlements in Nairobi County, Kenya.

The tool lets a reporter ask questions in plain language about Nairobi water and sanitation projects. Chat
queries run against a read-only SQLite database; CSV files in `data/` supply the separate oversight analysis.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
```

Production: `npm run build && npm start`.

Node >= 18 required. Chat queries use `assets/nairobi_water_projects.db`. Updating a CSV in `data/` does not
update the SQLite database.

## How it works

| Layer | Location | Notes |
| --- | --- | --- |
| Chat UI | `components/chat/chat-home.tsx` | Sends a question to the JSON chat endpoint and displays the answer and any returned rows. |
| Chat API | `app/api/chat/route.ts` | `POST /api/chat?format=json` returns JSON; `POST /api/chat` streams server-sent events. `GET /api/chat` reports the database schema. |
| AI pipeline | `lib/ai/pipeline.ts`, `lib/ai/prompts.ts` | Generates SQL from the question and schema, then summarizes non-empty results. Conversational questions bypass SQL. |
| SQLite | `lib/db/client.ts`, `lib/db/schema.ts`, `lib/db/validate.ts` | Loads the schema, validates generated SQL and executes it against the read-only database. |
| CSV data and oversight | `lib/data/` | Loads CSV datasets for separate rule-based analysis. |
| Pages | `app/page.tsx`, `app/method/`, `app/prompts/` | Chat, method and prompt-library pages. |

For data questions, the server first asks the model whether the requested project location is in Nairobi
County. Requests clearly outside the county are declined, and uncertain locations require clarification.
This is a best-effort check based on the model's existing knowledge, not a web lookup or an authoritative
boundary check; it can make mistakes. It adds a model call before SQL generation.
For in-scope questions, the server sends the question and database schema to the model to generate a SQL query.
Broad requests for water projects include sewer and sanitation projects; a specific type can still be requested.
The server validates the query before executing it. If there are rows, a second model call summarizes them;
otherwise, the server returns `The system could not find any matching results.` without a second model call.
Unanswerable questions and errors are reported separately from empty results. Query responses identify the
SQLite database and number of rows returned, not the original source documents.

## Connecting the fine-tuned model

Set these variables in `.env`:

```
AI_BASE_URL=https://your-host/v1
AI_API_KEY=your-api-key-here
AI_MODEL=your-fine-tuned-model-name
```

Any OpenAI-compatible `chat/completions` endpoint works. `AI_API_KEY` is required; the base URL and model
have defaults in `lib/ai/client.ts`. Chat returns an error if the model is not configured or cannot be reached;
it does not fall back to the CSV rules engine. The SQL-generation and result-interpretation prompts used by
chat are defined in `lib/ai/prompts.ts`.

## Status

MVP prototype with sample scraper datasets. Flags and findings are investigative *signals* requiring
verification against primary documents (Kenya's Access to Information Act, 2016, supports such requests) —
not verdicts. Figures are as published by each source page; "not disclosed" means absent from the scraped
page, not zero.
