import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { initDb } from "@healosbench/db";
import { loadEnv } from "@healosbench/env";
import {
  startRun,
  resumeRun,
  getRun,
  listRuns,
  getRunCases,
  addProgressListener,
  loadTranscripts,
  loadGold,
} from "./services/runner.service.js";
import type { CreateRunRequest, CompareRunsResponse, FieldScoreDeltas } from "@healosbench/shared";

// Load env and init DB
const env = loadEnv();
initDb();

const app = new Hono();

app.use("/*", cors({ origin: "*" }));

// --- API Routes ---

// List all runs
app.get("/api/v1/runs", (c) => {
  const allRuns = listRuns();
  return c.json(allRuns);
});

// Create a new run
app.post("/api/v1/runs", async (c) => {
  const body = (await c.req.json()) as CreateRunRequest;
  const strategy = body.strategy;
  const model = body.model || env.DEFAULT_MODEL;

  const runId = await startRun(strategy, model, body.dataset_filter, body.force);
  return c.json({ run_id: runId, status: "started" }, 201);
});

// Get run detail
app.get("/api/v1/runs/:id", (c) => {
  const runId = c.req.param("id");
  const run = getRun(runId);
  if (!run) return c.json({ error: "Run not found" }, 404);
  const cases = getRunCases(runId);
  return c.json({ ...run, cases });
});

// Resume a run
app.post("/api/v1/runs/:id/resume", async (c) => {
  const runId = c.req.param("id");
  await resumeRun(runId);
  return c.json({ run_id: runId, status: "resumed" });
});

// SSE progress stream
app.get("/api/v1/runs/:id/stream", (c) => {
  const runId = c.req.param("id");
  return streamSSE(c, async (stream) => {
    const remove = addProgressListener(runId, (event) => {
      stream.writeSSE({ data: JSON.stringify(event), event: event.type });
    });

    // Keep alive until run completes or client disconnects
    try {
      while (true) {
        const run = getRun(runId);
        if (run && (run.status === "completed" || run.status === "failed")) {
          break;
        }
        await stream.sleep(1000);
      }
    } finally {
      remove();
    }
  });
});

// Compare two runs
app.get("/api/v1/compare", (c) => {
  const runAId = c.req.query("run_a");
  const runBId = c.req.query("run_b");
  if (!runAId || !runBId)
    return c.json({ error: "run_a and run_b query params required" }, 400);

  const runA = getRun(runAId);
  const runB = getRun(runBId);
  if (!runA || !runB) return c.json({ error: "Run not found" }, 404);

  const casesA = getRunCases(runAId);
  const casesB = getRunCases(runBId);

  const casesAMap = new Map(casesA.map((c) => [c.transcript_id, c]));
  const casesBMap = new Map(casesB.map((c) => [c.transcript_id, c]));

  const allIds = new Set([...casesAMap.keys(), ...casesBMap.keys()]);

  const perCase = Array.from(allIds).map((id) => ({
    transcript_id: id,
    scores_a: casesAMap.get(id)?.scores || null,
    scores_b: casesBMap.get(id)?.scores || null,
  }));

  function delta(field: string): { a: number; b: number; delta: number; winner: "a" | "b" | "tie" } {
    const a = (runA!.aggregate_scores as any)?.[field] || 0;
    const b = (runB!.aggregate_scores as any)?.[field] || 0;
    const d = a - b;
    return { a, b, delta: d, winner: Math.abs(d) < 0.01 ? "tie" : d > 0 ? "a" : "b" };
  }

  const per_field_deltas: FieldScoreDeltas = {
    chief_complaint: delta("chief_complaint"),
    vitals: delta("vitals"),
    medications_f1: delta("medications_f1"),
    diagnoses_f1: delta("diagnoses_f1"),
    plan_f1: delta("plan_f1"),
    follow_up: delta("follow_up"),
  };

  const response: CompareRunsResponse = {
    run_a: runA,
    run_b: runB,
    per_field_deltas,
    per_case: perCase,
  };

  return c.json(response);
});

// Get transcript content
app.get("/api/v1/transcripts/:id", (c) => {
  const id = c.req.param("id");
  try {
    const transcripts = loadTranscripts([id]);
    const content = transcripts.get(id);
    if (!content) return c.json({ error: "Transcript not found" }, 404);
    return c.json({ id, content });
  } catch {
    return c.json({ error: "Transcript not found" }, 404);
  }
});

// Health check
app.get("/health", (c) => c.json({ status: "ok" }));

console.log(`Server starting on port ${env.PORT}`);

export default {
  port: env.PORT,
  fetch: app.fetch,
};
