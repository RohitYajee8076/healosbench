# HEALOSBENCH

Eval harness for structured clinical extraction. Takes doctor-patient transcripts, runs them through an LLM to extract structured medical data (chief complaint, vitals, meds, diagnoses, plan, follow-up), then scores the output against gold-standard annotations.

Three prompt strategies compared: `zero_shot`, `few_shot`, `cot`. Results and analysis in [NOTES.md](NOTES.md).

## Quick start

```bash
# install
bun install

# set up your env (see below)
cp apps/server/.env.example apps/server/.env
# edit .env with your Anthropic key

# run tests (no API key needed)
cd apps/server && bun test

# start dev (server + dashboard)
cd ../.. && bun run dev
# server: http://localhost:8787
# dashboard: http://localhost:3000

# CLI eval (makes real API calls, costs money)
bun run eval -- --strategy=zero_shot
bun run eval -- --strategy=few_shot
bun run eval -- --strategy=cot
```

## Environment

Create `apps/server/.env`:

```
ANTHROPIC_API_KEY=your-key-here
ANTHROPIC_BASE_URL=https://api.anthropic.com    # or your Azure endpoint
DEFAULT_MODEL=claude-haiku-4-5-20251001
DATABASE_URL=./healosbench.db
PORT=8787
MAX_CONCURRENCY=5
```

## Project structure

```
data/
  transcripts/    50 synthetic doctor-patient transcripts
  gold/           50 ground-truth JSON extractions
  schema.json     JSON Schema for extraction output

packages/
  env/            Typed env loading (Zod)
  shared/         Shared types + DTOs
  db/             SQLite + Drizzle ORM
  llm/            Anthropic SDK wrapper, strategies, tool use, retries

apps/
  server/         Hono API on :8787 — runs evals, stores results
  web/            Next.js dashboard on :3000 — view runs, compare strategies
```

## How it works

1. **Extract** — Send transcript + system prompt to Claude via tool use. Model returns structured JSON matching `schema.json`. If validation fails, errors are fed back for self-correction (up to 3 attempts).

2. **Evaluate** — Compare predicted output against gold standard using per-field metrics:
   - Chief complaint: fuzzy string match (token-set ratio + Levenshtein)
   - Vitals: exact match per sub-field, temp_f within 0.2°F
   - Medications: set-based F1 with fuzzy name matching + frequency normalization
   - Diagnoses: set-based F1 + ICD-10 bonus
   - Plan: set-based F1 with lower fuzzy threshold (plan items get paraphrased)
   - Follow-up: exact on interval_days, fuzzy on reason

3. **Detect hallucinations** — Check if predicted values are grounded in the transcript via substring/fuzzy matching.

4. **Dashboard** — View all runs, drill into per-case scores, see transcript with grounding highlights, compare two runs side-by-side.

## Strategies

| Strategy | Description | Tokens |
|----------|-------------|--------|
| `zero_shot` | Minimal prompt, relies on tool schema | ~200 |
| `few_shot` | 2 worked examples in system prompt | ~600 |
| `cot` | Step-by-step extraction guidance | ~500 |

Adding a new strategy: create a file in `packages/llm/src/strategies/`, export a `PromptStrategyModule`, register it in `index.ts`.

## Tests

```bash
cd apps/server && bun test
```

27 tests covering: fuzzy matching, F1 computation, frequency normalization, hallucination detection, vitals tolerance, prompt hash stability, resumability, idempotency, rate-limit backoff, schema validation retries.

## Tech

- Bun 1.3+ (runtime + package manager + test runner)
- Hono (server)
- Next.js 15 + React 19 + Tailwind 4 (dashboard)
- SQLite via bun:sqlite + Drizzle ORM (storage)
- Anthropic SDK with tool use (extraction)
- Ajv (JSON Schema validation), Zod (env validation)

## Notes on deviations from spec

- **SQLite instead of Postgres** — No Docker available. Same Drizzle patterns, ~10 line swap to switch back.
