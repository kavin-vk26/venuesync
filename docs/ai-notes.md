# AI Design Notes — Model Choice, Prompts and Accuracy

## Model choice

| Concern | Decision |
|---|---|
| Model | OpenAI **GPT-4o-mini** via the official `openai` SDK |
| Why this model | Best cost/quality ratio for short structured tasks; fast enough to call inline within request handlers |
| API key handling | Server-side only (`OPENAI_API_KEY` env var). The key is never shipped to the client |
| Failure policy | Every AI feature wraps its model call in try/catch and falls back to deterministic, rule-based output. The app is fully functional with an empty key — reviewers can run it without paid credentials |
| Human-in-the-loop | The model never approves a booking and never publishes text. Slot suggestions and quantities are proposals the user applies; announcements require an explicit publish action |

## Where AI is used

### 1. Slot suggestions (`POST /api/ai/suggest-slots`)
- **Deterministic core:** candidate slots are computed by `suggestFreeSlots()` from real approved bookings (see `docs/booking-engine.md`). The model cannot invent availability.
- **Prompt:** given the space name, requested start, duration and the computed free slots, "write a short, friendly message suggesting these alternatives".
- **Fallback:** a fixed message with the slot list.

### 2. Resource estimation (`POST /api/ai/estimate-resources`)
- **Prompt:** event type, expected attendance, duration and the catalogue of resources with maximum quantities; respond only with a JSON array of `{name, type, suggested_quantity, reason}`, including only resources actually needed; quantity must not exceed the stated maximum.
- **Parsing:** response JSON is extracted and validated; parse failures fall back to rules.
- **Fallback rules:** security ≈ attendance/200, stewards ≈ attendance/100, cleaning ≈ attendance/500, medical ≈ max(2, attendance/2000), barriers ≈ attendance/50 — clamped to catalogue maximums.

### 3. Announcement drafting (`POST /api/ai/generate-announcement/:id`)
- **Prompts:** one system prompt per output ("concise venue event summaries, max 2 sentences"; "exciting public announcements for an arena, max 4 sentences") plus the event facts (title, space, layout, capacity, date/time, attendance).
- **Drafts are stored** in `events.ai_summary` / `ai_announcement` and are clearly labelled as drafts; publishing is a separate, human-triggered action that copies the reviewed text into the public listing fields.

### 4. Decision assessment (inside `GET /api/events/:id/decision-brief`)
- **Prompt:** a senior-venue-operations persona; inputs are the event facts and the machine-computed check results (each with ok/warning/error and its message); asked for a one-sentence recommendation, 2–3 key considerations and specific advice.
- **Fallback:** recommendation derived mechanically from the check statuses (any error → reject; any warning → review carefully; otherwise approve) with the non-ok messages listed as key points.

## Accuracy and safety notes

- Availability, capacity and clash outcomes are **never** model outputs — the model only words explanations around engine-computed results, so scheduling correctness does not depend on the model.
- Where structured output is expected, prompts request JSON only, and parsing failures degrade to the rule-based fallback instead of surfacing raw text.
- Suggested quantities are upper-bound-clamped server-side to catalogue maximums regardless of what the model returns.
