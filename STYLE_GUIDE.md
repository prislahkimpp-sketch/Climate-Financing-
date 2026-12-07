# Style guide — Water & Climate Finance Tracker

Design rules for the chat-style dashboard.

## Palette
Plain colours and their tints only. No gradients anywhere.

| Role | Hue | Token |
| --- | --- | --- |
| Primary (actions, send button) | green `#15803d` | `--primary` |
| Secondary (links, secondary actions) | blue `#2563eb` | `--secondary` |
| Accent (eyebrows, brand marks) | brown `#8b5a2b` | `--accent-strong` (tint: `--accent` / `--accent-foreground`) |
| Neutral surfaces | white / gray | `--background`, `--card`, `--muted`, `--border` |
| Chart series | green, blue, brown variants + neutral | `--chart-1..5` |

All tokens live in `app/globals.css` (`:root` and `.dark`); the palette is changed in that one file.

## Look & feel
- Clean, minimal, newsroom tool. It must NOT look like an AI chatbot: no sparkles, bots, "AI" labels, or chat bubbles for answers.
- Icons from `lucide-react`; never emojis.
- One conversational surface: prompt sits above its answer; text box + submit stay reachable at the bottom of the thread (Enter sends, Shift+Enter newline).
- Text: DM Sans (body), Plus Jakarta Sans (display), JetBrains Mono (numbers/code).
- Responses: plain prose, optionally followed by a bordered table card or a plain recharts visual. Every response carries a small provenance line (file, record count) and copy/share icon buttons.

## Copy
- Say "records", "records that publish no figures", "not disclosed" — never "rows missing values" or "N/A cleaned".
- Figures are as published by each source page. "Not disclosed" is not zero.
