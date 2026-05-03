# HEALOSBENCH - Notes

## Results

Ran all 3 strategies on claude-haiku-4-5-20251001, 50 cases each.

| Field                 | zero_shot | few_shot |   cot   | Best      |
|-----------------------|-----------|----------|---------|-----------|
| Chief Complaint       |     0.589 |    0.656 |   0.589 | few_shot  |
| Vitals                |     1.000 |    1.000 |   1.000 | tie       |
| Medications (F1)      |     0.705 |    0.700 |   0.641 | zero_shot |
| Medications (Prec.)   |     0.705 |    0.698 |   0.631 | zero_shot |
| Medications (Recall)  |     0.705 |    0.702 |   0.658 | zero_shot |
| Diagnoses (F1)        |     0.890 |    0.861 |   0.850 | zero_shot |
| Plan (F1)             |     0.875 |    0.887 |   0.863 | few_shot  |
| Follow-up             |     0.702 |    0.704 |   0.701 | few_shot  |
| Schema Failures       |         0 |        0 |       0 | all clean |
| Hallucinations        |        94 |       73 |      89 | few_shot  |
| Cost (USD)            |    $2.639 |   $3.027 |  $2.914 | zero_shot |
| Wall Time             |     77.9s |    72.1s |   79.0s | few_shot  |
| Input Tokens          |    79,973 |  108,823 |  97,123 | zero_shot |
| Output Tokens         |    19,197 |   18,597 |  19,426 | zero_shot |

## What surprised me

**zero_shot beat cot on meds and diagnoses.** I was sure chain-of-thought would help with structured fields since there's more room for the model to reason about matching dose formats, frequencies, etc. But nope — the bare-bones prompt did better. My read: the cot prompt had too many instructions and the model started second-guessing itself, leading to weird frequency normalizations and missed meds. Less is more here.

**few_shot crushed chief complaint.** Makes sense in hindsight — the examples set the right "tone" for how detailed a chief complaint should be. Without examples, zero_shot and cot both tended to be either too terse or too verbose.

**Vitals: 1.000 across the board.** Not even close to interesting. Vitals are just numbers sitting in obvious spots in the transcript ("BP 120/80, HR 72..."). Even the dumbest prompt nails this. I wouldn't spend any more time optimizing vitals extraction.

**Hallucination count is noisy.** 73-94 sounds bad, but most of these are false positives from my grounding checker. Plan items like "Rest and drink plenty of fluids" get flagged because the transcript says something like "take it easy, make sure you're hydrating" — same meaning, different words. The substring/fuzzy approach is too strict for paraphrased content. A semantic similarity model would fix this but felt like overkill for this project.

**Zero schema failures.** Forced tool use with `tool_choice` works. The retry loop never fired once across 150 calls. This is the way to do structured extraction — not JSON.parse on raw model text.

## Which strategy I'd ship

**few_shot.** It wins on the most fields (CC, plan, follow-up), has 22% fewer hallucinations than zero_shot, and the med/diagnosis gap is only 1-4%. The extra cost (~$0.40/run) comes from the longer system prompt, but with prompt caching on a direct Anthropic endpoint that'd be nearly free after the first call.

## Architecture notes

**SQLite instead of Postgres** — I don't have Docker on this machine, so I swapped Postgres for bun:sqlite with the same Drizzle ORM schema. Swapping back would be ~10 lines in `packages/db/src/client.ts`.

**Prompt caching** — System prompt uses `cache_control: { type: "ephemeral" }`. The cache_read_input_tokens field is tracked per run and visible in the dashboard. On repeated runs within the ~5 min cache window, you'll see cache hits reduce input token costs.

**Concurrency** — Semaphore-based, not `Promise.all(50)`. On 429s, reads `retry-after` header with fallback to exponential backoff (2s * attempt). Rate-limit retries don't eat into the 3-attempt validation cap.

**Prompt hashing** — SHA-256 of system prompt text, truncated to 16 hex chars. Any character change = new hash. Stored per run so you can always trace back to the exact prompt.

## Strategies

**zero_shot** — ~200 tokens. "Here's a transcript, extract clinical data." Relies on the tool schema to communicate structure. Surprisingly competitive.

**few_shot** — ~600 tokens. Same base + 2 worked examples covering edge cases (null vitals, multiple meds, frequency normalization). The examples anchor the model's output format.

**cot** — ~500 tokens. Step-by-step extraction guidance per field. Where to look, how to normalize, when to use null. Underperformed — probably too prescriptive.

Adding a 4th strategy: create a file in `packages/llm/src/strategies/`, export a `PromptStrategyModule`, register in `index.ts`. Maybe 30 lines.

## Metrics rationale

| Field | Metric | Reasoning |
|-------|--------|-----------|
| chief_complaint | Token-set ratio + Levenshtein | Short free text, word order doesn't matter |
| vitals | Exact match per field, temp_f ±0.2°F | Numeric values, but temp rounding happens |
| medications | Set F1, fuzzy name + normalized freq | Need "BID" = "twice daily", order-independent |
| diagnoses | Set F1 + ICD-10 bonus (up to 10%) | Same as meds; ICD-10 match deserves credit |
| plan | Set F1, lower threshold (0.4) | Plan items get heavily paraphrased |
| follow_up | Exact interval_days + fuzzy reason | Days are exact; reason is always reworded |

## Hallucination detection

Simple grounding check: for each predicted value (med name, diagnosis, plan item, chief complaint), verify it appears in the transcript via substring or fuzzy window match. Conservative on purpose — flags paraphrasing as hallucination, but catches genuine fabrication (e.g., a medication name that literally never appears in the conversation).

## Tests (27 passing)

Covers: fuzzy med matching, frequency normalization, F1 computation, empty sets, hallucination grounding (positive + negative), vitals tolerance, prompt hash stability/divergence, chief complaint fuzzy, follow-up scoring, diagnoses F1, resumability, idempotency, rate-limit backoff (mocked 429), schema validation retry path.

Run with: `cd apps/server && bun test`

## What I'd do next

1. Semantic similarity for hallucination detection (embeddings instead of substring matching)
2. Prompt diff view — show what changed between versions, which cases regressed
3. Cross-model comparison (Haiku vs Sonnet on same strategy)
4. Cost guardrail — estimate tokens upfront, refuse if projected cost exceeds cap
5. CI integration — GitHub Action that runs eval on PR, posts score delta as comment

## What I cut

- Auth (not needed for an eval harness)
- UI polish (Tailwind defaults, it's functional)
- Deployment/Docker (local-only is fine for this)
- Postgres (SQLite, same Drizzle patterns, zero setup)
- packages/auth, packages/config, packages/ui (spec mentioned them as pre-existing, not needed here)
