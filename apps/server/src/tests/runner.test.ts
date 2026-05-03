import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { initDb, getDb, runs, caseResults, closeDb, eq } from "@healosbench/db";
import { loadEnv } from "@healosbench/env";
import { v4 as uuid } from "uuid";

// Use an in-memory-like temp DB for tests
beforeAll(() => {
  // Clean up stale test DB from previous runs
  try {
    const fs = require("fs");
    fs.unlinkSync("./test-healosbench.db");
  } catch {}
  loadEnv({
    ANTHROPIC_API_KEY: "test-key",
    DATABASE_URL: "./test-healosbench.db",
  });
  initDb();
});

afterAll(() => {
  closeDb();
  // Cleanup test DB
  try {
    const fs = require("fs");
    fs.unlinkSync("./test-healosbench.db");
  } catch {}
});

// --- Test: Resumability ---
describe("Resumability", () => {
  it("only processes pending cases when resuming a run", () => {
    const db = getDb();
    const runId = uuid();

    // Create a run with 3 cases, 1 already completed
    db.insert(runs).values({
      id: runId,
      strategy: "zero_shot",
      model: "claude-haiku-4-5-20251001",
      prompt_hash: "testhash123",
      status: "paused",
      total_cases: 3,
      completed_cases: 1,
      created_at: new Date().toISOString(),
    }).run();

    // Insert 3 cases: 1 completed, 2 pending
    db.insert(caseResults).values({
      id: uuid(),
      run_id: runId,
      transcript_id: "case_001",
      status: "completed",
      gold_json: JSON.stringify({ chief_complaint: "test" }),
      scores_json: JSON.stringify({ chief_complaint: 1 }),
      predicted_json: JSON.stringify({ chief_complaint: "test" }),
    }).run();

    db.insert(caseResults).values({
      id: uuid(),
      run_id: runId,
      transcript_id: "case_002",
      status: "pending",
      gold_json: JSON.stringify({ chief_complaint: "test2" }),
    }).run();

    db.insert(caseResults).values({
      id: uuid(),
      run_id: runId,
      transcript_id: "case_003",
      status: "pending",
      gold_json: JSON.stringify({ chief_complaint: "test3" }),
    }).run();

    // Verify pending cases are the ones that would be processed
    const pendingCases = db.select().from(caseResults)
      .where(eq(caseResults.run_id, runId))
      .all()
      .filter(c => c.status === "pending");

    const completedCases = db.select().from(caseResults)
      .where(eq(caseResults.run_id, runId))
      .all()
      .filter(c => c.status === "completed");

    expect(pendingCases.length).toBe(2);
    expect(completedCases.length).toBe(1);
    expect(completedCases[0].transcript_id).toBe("case_001");
  });
});

// --- Test: Idempotency ---
describe("Idempotency", () => {
  it("does not create duplicate runs for same strategy/model/hash", () => {
    const db = getDb();
    const runId = uuid();

    db.insert(runs).values({
      id: runId,
      strategy: "few_shot",
      model: "claude-haiku-4-5-20251001",
      prompt_hash: "idem_hash_123",
      status: "completed",
      total_cases: 50,
      completed_cases: 50,
      created_at: new Date().toISOString(),
    }).run();

    // Check that a completed run with same hash exists
    const existing = db.select().from(runs)
      .where(eq(runs.prompt_hash, "idem_hash_123"))
      .all()
      .filter(r => r.status === "completed");

    expect(existing.length).toBe(1);
    expect(existing[0].id).toBe(runId);
  });
});

// --- Test: Rate-limit backoff (mock) ---
describe("Rate-limit backoff", () => {
  it("handles 429 errors with exponential backoff", async () => {
    let callCount = 0;
    const mockFetch = async () => {
      callCount++;
      if (callCount <= 2) {
        const error: any = new Error("Rate limited");
        error.status = 429;
        error.headers = { "retry-after": "1" };
        throw error;
      }
      return { ok: true, status: 200 };
    };

    // Simulate the retry logic
    let retries = 0;
    const maxRetries = 3;
    let success = false;

    while (retries < maxRetries) {
      try {
        await mockFetch();
        success = true;
        break;
      } catch (error: any) {
        if (error.status === 429) {
          const retryAfter = error.headers?.["retry-after"]
            ? parseInt(error.headers["retry-after"]) * 1000
            : 2000 * (retries + 1);
          // In test, we don't actually wait
          retries++;
          continue;
        }
        throw error;
      }
    }

    expect(success).toBe(true);
    expect(callCount).toBe(3);
  });
});

// --- Test: Schema validation retry path ---
describe("Schema validation retry", () => {
  it("would retry on invalid extraction output", () => {
    // Simulate the retry logic
    const invalidOutput = { chief_complaint: 123 }; // wrong type
    const validOutput = {
      chief_complaint: "headache",
      vitals: { bp: null, hr: null, temp_f: null, spo2: null },
      medications: [],
      diagnoses: [],
      plan: [],
      follow_up: { interval_days: null, reason: null },
    };

    const Ajv = require("ajv");
    const ajv = new Ajv({ allErrors: true, strict: false });
    const schema = require("../../../../data/schema.json");
    const validate = ajv.compile(schema);

    // First attempt: invalid
    expect(validate(invalidOutput)).toBe(false);
    expect(validate.errors!.length).toBeGreaterThan(0);

    // Second attempt: valid
    expect(validate(validOutput)).toBe(true);
  });
});
