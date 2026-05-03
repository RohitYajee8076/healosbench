import { v4 as uuid } from "uuid";
import { getDb, runs, caseResults, eq, and } from "@healosbench/db";
import { extract } from "@healosbench/llm";
import { getPromptHash, getStrategy } from "@healosbench/llm";
import {
  evaluateCase,
  aggregateScores,
  detectHallucinations,
} from "./evaluate.service.js";
import type {
  PromptStrategy,
  CaseResult,
  FieldScores,
  RunSummary,
  TokenUsage,
  SSEProgressEvent,
} from "@healosbench/shared";
import { readdirSync, readFileSync } from "fs";
import { resolve } from "path";
import { getEnv } from "@healosbench/env";

// --- Data loading ---

function getDataDir(): string {
  // Try relative to cwd, then from project root
  const candidates = [
    resolve(process.cwd(), "../../data"),
    resolve(process.cwd(), "data"),
  ];
  for (const dir of candidates) {
    try {
      readdirSync(dir);
      return dir;
    } catch {}
  }
  throw new Error("Cannot find data directory");
}

export function loadTranscripts(filter?: string[]): Map<string, string> {
  const dataDir = getDataDir();
  const transcriptsDir = resolve(dataDir, "transcripts");
  const files = readdirSync(transcriptsDir).filter((f) => f.endsWith(".txt"));
  const result = new Map<string, string>();
  for (const file of files) {
    const id = file.replace(".txt", "");
    if (filter && !filter.includes(id)) continue;
    result.set(id, readFileSync(resolve(transcriptsDir, file), "utf-8"));
  }
  return result;
}

export function loadGold(transcriptId: string): any {
  const dataDir = getDataDir();
  const goldPath = resolve(dataDir, "gold", `${transcriptId}.json`);
  return JSON.parse(readFileSync(goldPath, "utf-8"));
}

// --- Semaphore for concurrency control ---

class Semaphore {
  private queue: (() => void)[] = [];
  private running = 0;

  constructor(private maxConcurrency: number) {}

  async acquire(): Promise<void> {
    if (this.running < this.maxConcurrency) {
      this.running++;
      return;
    }
    return new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
  }

  release(): void {
    this.running--;
    const next = this.queue.shift();
    if (next) {
      this.running++;
      next();
    }
  }
}

// --- Cost calculation ---
// Pricing per 1M tokens
const PRICING: Record<string, { input: number; output: number; cache_read: number; cache_write: number }> = {
  "claude-haiku-4-5-20251001": { input: 0.80, output: 4.00, cache_read: 0.08, cache_write: 1.00 },
  "claude-sonnet-4-6-20250514": { input: 3.00, output: 15.00, cache_read: 0.30, cache_write: 3.75 },
  "claude-opus-4-6": { input: 15.00, output: 75.00, cache_read: 1.50, cache_write: 18.75 },
};

function calculateCost(tokens: TokenUsage, model: string): number {
  const pricing = PRICING[model] || PRICING["claude-haiku-4-5-20251001"];
  return (
    (tokens.input_tokens * pricing.input +
      tokens.output_tokens * pricing.output +
      tokens.cache_read_input_tokens * pricing.cache_read +
      tokens.cache_creation_input_tokens * pricing.cache_write) /
    1_000_000
  );
}

// --- Active event listeners for SSE ---
type ProgressCallback = (event: SSEProgressEvent) => void;
const listeners = new Map<string, Set<ProgressCallback>>();

export function addProgressListener(
  runId: string,
  cb: ProgressCallback
): () => void {
  if (!listeners.has(runId)) listeners.set(runId, new Set());
  listeners.get(runId)!.add(cb);
  return () => listeners.get(runId)?.delete(cb);
}

function emitProgress(event: SSEProgressEvent) {
  const cbs = listeners.get(event.run_id);
  if (cbs) {
    for (const cb of cbs) cb(event);
  }
}

// --- Runner ---

export async function startRun(
  strategy: PromptStrategy,
  model: string,
  datasetFilter?: string[],
  force?: boolean
): Promise<string> {
  const db = getDb();
  const env = getEnv();
  const strategyModule = getStrategy(strategy);
  const promptHash = getPromptHash(strategyModule.systemPrompt);
  const transcripts = loadTranscripts(datasetFilter);

  // Idempotency: check if a run with same strategy+model+prompt_hash exists
  if (!force) {
    const existing = db
      .select()
      .from(runs)
      .where(
        and(
          eq(runs.strategy, strategy),
          eq(runs.model, model),
          eq(runs.prompt_hash, promptHash)
        )
      )
      .all();

    const completedRun = existing.find((r) => r.status === "completed");
    if (completedRun) return completedRun.id;
  }

  const runId = uuid();
  const now = new Date().toISOString();

  db.insert(runs)
    .values({
      id: runId,
      strategy,
      model,
      prompt_hash: promptHash,
      status: "running",
      total_cases: transcripts.size,
      completed_cases: 0,
      created_at: now,
    })
    .run();

  // Create case result rows
  for (const [transcriptId] of transcripts) {
    const gold = loadGold(transcriptId);
    db.insert(caseResults)
      .values({
        id: uuid(),
        run_id: runId,
        transcript_id: transcriptId,
        status: "pending",
        gold_json: JSON.stringify(gold),
      })
      .run();
  }

  // Execute asynchronously
  executeRun(runId, strategy, model, transcripts, env.MAX_CONCURRENCY).catch(
    (err) => {
      console.error(`Run ${runId} failed:`, err);
      db.update(runs).set({ status: "failed" }).where(eq(runs.id, runId)).run();
    }
  );

  return runId;
}

export async function resumeRun(runId: string): Promise<void> {
  const db = getDb();
  const run = db.select().from(runs).where(eq(runs.id, runId)).get();
  if (!run) throw new Error(`Run ${runId} not found`);
  if (run.status === "completed") return;

  const env = getEnv();
  const transcripts = loadTranscripts();

  db.update(runs).set({ status: "running" }).where(eq(runs.id, runId)).run();

  executeRun(
    runId,
    run.strategy as PromptStrategy,
    run.model,
    transcripts,
    env.MAX_CONCURRENCY
  ).catch((err) => {
    console.error(`Run ${runId} resume failed:`, err);
    db.update(runs).set({ status: "failed" }).where(eq(runs.id, runId)).run();
  });
}

async function executeRun(
  runId: string,
  strategy: PromptStrategy,
  model: string,
  transcripts: Map<string, string>,
  maxConcurrency: number
) {
  const db = getDb();
  const semaphore = new Semaphore(maxConcurrency);
  const startTime = Date.now();

  // Get pending cases
  const cases = db
    .select()
    .from(caseResults)
    .where(
      and(eq(caseResults.run_id, runId), eq(caseResults.status, "pending"))
    )
    .all();

  const completedCount = db
    .select()
    .from(caseResults)
    .where(
      and(eq(caseResults.run_id, runId), eq(caseResults.status, "completed"))
    )
    .all().length;

  let completed = completedCount;
  const totalCases = cases.length + completedCount;
  const allScores: FieldScores[] = [];
  let totalHallucinations = 0;
  let totalSchemaFailures = 0;
  const totalTokens: TokenUsage = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  };

  // Collect scores from already-completed cases
  const completedCases = db
    .select()
    .from(caseResults)
    .where(
      and(eq(caseResults.run_id, runId), eq(caseResults.status, "completed"))
    )
    .all();

  for (const c of completedCases) {
    if (c.scores_json) allScores.push(JSON.parse(c.scores_json));
    totalTokens.input_tokens += c.input_tokens;
    totalTokens.output_tokens += c.output_tokens;
    totalTokens.cache_read_input_tokens += c.cache_read_input_tokens;
    totalTokens.cache_creation_input_tokens += c.cache_creation_input_tokens;
    if (!c.schema_valid) totalSchemaFailures++;
    const hallucinations = JSON.parse(c.hallucinations_json || "[]");
    totalHallucinations += hallucinations.length;
  }

  const promises = cases.map(async (caseRow) => {
    await semaphore.acquire();
    try {
      const transcript = transcripts.get(caseRow.transcript_id);
      if (!transcript) {
        throw new Error(`Transcript ${caseRow.transcript_id} not found`);
      }

      // Mark as running
      db.update(caseResults)
        .set({ status: "running" })
        .where(eq(caseResults.id, caseRow.id))
        .run();

      const result = await extract(transcript, strategy, model);
      const gold = JSON.parse(caseRow.gold_json);

      let scores: FieldScores | null = null;
      let hallucinations: string[] = [];

      if (result.extraction) {
        scores = evaluateCase(result.extraction, gold);
        hallucinations = detectHallucinations(result.extraction, transcript);
      }

      // Update case result
      db.update(caseResults)
        .set({
          status: "completed",
          scores_json: scores ? JSON.stringify(scores) : null,
          predicted_json: result.extraction
            ? JSON.stringify(result.extraction)
            : null,
          attempts_json: JSON.stringify(result.attempts),
          hallucinations_json: JSON.stringify(hallucinations),
          schema_valid: result.schema_valid,
          wall_time_ms: result.wall_time_ms,
          input_tokens: result.tokens.input_tokens,
          output_tokens: result.tokens.output_tokens,
          cache_read_input_tokens: result.tokens.cache_read_input_tokens,
          cache_creation_input_tokens:
            result.tokens.cache_creation_input_tokens,
        })
        .where(eq(caseResults.id, caseRow.id))
        .run();

      // Update run totals
      completed++;
      if (scores) allScores.push(scores);
      if (!result.schema_valid) totalSchemaFailures++;
      totalHallucinations += hallucinations.length;
      totalTokens.input_tokens += result.tokens.input_tokens;
      totalTokens.output_tokens += result.tokens.output_tokens;
      totalTokens.cache_read_input_tokens +=
        result.tokens.cache_read_input_tokens;
      totalTokens.cache_creation_input_tokens +=
        result.tokens.cache_creation_input_tokens;

      db.update(runs)
        .set({ completed_cases: completed })
        .where(eq(runs.id, runId))
        .run();

      emitProgress({
        type: "case_complete",
        run_id: runId,
        transcript_id: caseRow.transcript_id,
        completed,
        total: totalCases,
        scores: scores || undefined,
      });
    } finally {
      semaphore.release();
    }
  });

  await Promise.all(promises);

  // Finalize run
  const aggScores = aggregateScores(allScores);
  const wallTime = Date.now() - startTime;
  const cost = calculateCost(totalTokens, model);

  db.update(runs)
    .set({
      status: "completed",
      completed_cases: completed,
      aggregate_scores_json: JSON.stringify(aggScores),
      hallucination_count: totalHallucinations,
      schema_failure_count: totalSchemaFailures,
      input_tokens: totalTokens.input_tokens,
      output_tokens: totalTokens.output_tokens,
      cache_read_input_tokens: totalTokens.cache_read_input_tokens,
      cache_creation_input_tokens: totalTokens.cache_creation_input_tokens,
      total_cost_usd: cost,
      wall_time_ms: wallTime,
    })
    .where(eq(runs.id, runId))
    .run();

  emitProgress({
    type: "run_complete",
    run_id: runId,
    completed,
    total: totalCases,
  });
}

// --- Query helpers ---

export function getRun(runId: string): RunSummary | null {
  const db = getDb();
  const run = db.select().from(runs).where(eq(runs.id, runId)).get();
  if (!run) return null;
  return toRunSummary(run);
}

export function listRuns(): RunSummary[] {
  const db = getDb();
  const allRuns = db.select().from(runs).all();
  return allRuns.map(toRunSummary);
}

export function getRunCases(runId: string): CaseResult[] {
  const db = getDb();
  const cases = db
    .select()
    .from(caseResults)
    .where(eq(caseResults.run_id, runId))
    .all();

  return cases.map((c) => ({
    transcript_id: c.transcript_id,
    status: c.status as any,
    scores: c.scores_json ? JSON.parse(c.scores_json) : null,
    predicted: c.predicted_json ? JSON.parse(c.predicted_json) : null,
    gold: JSON.parse(c.gold_json),
    attempts: JSON.parse(c.attempts_json),
    hallucinations: JSON.parse(c.hallucinations_json),
    schema_valid: !!c.schema_valid,
    wall_time_ms: c.wall_time_ms,
    tokens: {
      input_tokens: c.input_tokens,
      output_tokens: c.output_tokens,
      cache_read_input_tokens: c.cache_read_input_tokens,
      cache_creation_input_tokens: c.cache_creation_input_tokens,
    },
  }));
}

function toRunSummary(run: any): RunSummary {
  return {
    id: run.id,
    strategy: run.strategy as PromptStrategy,
    model: run.model,
    prompt_hash: run.prompt_hash,
    status: run.status as any,
    total_cases: run.total_cases,
    completed_cases: run.completed_cases,
    aggregate_scores: run.aggregate_scores_json
      ? JSON.parse(run.aggregate_scores_json)
      : null,
    hallucination_count: run.hallucination_count,
    schema_failure_count: run.schema_failure_count,
    total_tokens: {
      input_tokens: run.input_tokens,
      output_tokens: run.output_tokens,
      cache_read_input_tokens: run.cache_read_input_tokens,
      cache_creation_input_tokens: run.cache_creation_input_tokens,
    },
    total_cost_usd: run.total_cost_usd,
    wall_time_ms: run.wall_time_ms,
    created_at: run.created_at,
  };
}
