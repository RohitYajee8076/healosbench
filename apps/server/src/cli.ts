import { initDb } from "@healosbench/db";
import { loadEnv } from "@healosbench/env";
import { getPromptHash, getStrategy } from "@healosbench/llm";
import {
  startRun,
  getRun,
  getRunCases,
} from "./services/runner.service.js";
import type { PromptStrategy, FieldScores } from "@healosbench/shared";

// Parse CLI args
const args = process.argv.slice(2);
const argsMap = new Map<string, string>();
for (const arg of args) {
  if (arg.startsWith("--")) {
    const [key, value] = arg.slice(2).split("=");
    argsMap.set(key, value || "true");
  }
}

const strategy = (argsMap.get("strategy") || "zero_shot") as PromptStrategy;
const force = argsMap.get("force") === "true";

async function main() {
  const env = loadEnv();
  const model = argsMap.get("model") || env.DEFAULT_MODEL;
  initDb();

  const strategyModule = getStrategy(strategy);
  const promptHash = getPromptHash(strategyModule.systemPrompt);

  console.log(`\n  HEALOSBENCH CLI`);
  console.log(`  Strategy: ${strategy}`);
  console.log(`  Model:    ${model}`);
  console.log(`  Prompt:   ${promptHash}`);
  console.log(`  ---`);

  const runId = await startRun(strategy, model, undefined, force);
  console.log(`  Run ID:   ${runId}`);
  console.log(`  Running...`);

  // Poll for completion
  let lastCompleted = 0;
  while (true) {
    await new Promise((r) => setTimeout(r, 2000));
    const run = getRun(runId);
    if (!run) break;

    if (run.completed_cases !== lastCompleted) {
      lastCompleted = run.completed_cases;
      process.stdout.write(
        `\r  Progress: ${run.completed_cases}/${run.total_cases} cases`
      );
    }

    if (run.status === "completed" || run.status === "failed") {
      console.log("");
      printSummary(run.id);
      break;
    }
  }
}

function printSummary(runId: string) {
  const run = getRun(runId);
  if (!run) return;

  const scores = run.aggregate_scores as FieldScores | null;

  console.log(`\n  === Results ===`);
  console.log(`  Status:       ${run.status}`);
  console.log(`  Cases:        ${run.completed_cases}/${run.total_cases}`);
  console.log(`  Wall time:    ${(run.wall_time_ms / 1000).toFixed(1)}s`);
  console.log(`  Cost:         $${run.total_cost_usd.toFixed(4)}`);
  console.log(`  Schema fails: ${run.schema_failure_count}`);
  console.log(`  Hallucinations: ${run.hallucination_count}`);
  console.log(`  Tokens: in=${run.total_tokens.input_tokens} out=${run.total_tokens.output_tokens} cache_read=${run.total_tokens.cache_read_input_tokens} cache_write=${run.total_tokens.cache_creation_input_tokens}`);

  if (scores) {
    console.log(`\n  --- Per-field scores ---`);
    console.log(`  ${"Field".padEnd(25)} ${"Score".padStart(8)}`);
    console.log(`  ${"─".repeat(34)}`);
    console.log(
      `  ${"Chief Complaint".padEnd(25)} ${scores.chief_complaint.toFixed(3).padStart(8)}`
    );
    console.log(
      `  ${"Vitals".padEnd(25)} ${scores.vitals.toFixed(3).padStart(8)}`
    );
    console.log(
      `  ${"Medications (F1)".padEnd(25)} ${scores.medications_f1.toFixed(3).padStart(8)}`
    );
    console.log(
      `  ${"Medications (Precision)".padEnd(25)} ${scores.medications_precision.toFixed(3).padStart(8)}`
    );
    console.log(
      `  ${"Medications (Recall)".padEnd(25)} ${scores.medications_recall.toFixed(3).padStart(8)}`
    );
    console.log(
      `  ${"Diagnoses (F1)".padEnd(25)} ${scores.diagnoses_f1.toFixed(3).padStart(8)}`
    );
    console.log(
      `  ${"Plan (F1)".padEnd(25)} ${scores.plan_f1.toFixed(3).padStart(8)}`
    );
    console.log(
      `  ${"Follow-up".padEnd(25)} ${scores.follow_up.toFixed(3).padStart(8)}`
    );
  }

  // Per-case table
  const cases = getRunCases(runId);
  console.log(`\n  --- Per-case scores ---`);
  console.log(
    `  ${"Case".padEnd(14)} ${"CC".padStart(6)} ${"Vitals".padStart(6)} ${"Med F1".padStart(6)} ${"Dx F1".padStart(6)} ${"Plan".padStart(6)} ${"F/U".padStart(6)} ${"Halluc".padStart(6)}`
  );
  console.log(`  ${"─".repeat(58)}`);

  for (const c of cases) {
    if (!c.scores) continue;
    console.log(
      `  ${c.transcript_id.padEnd(14)} ${c.scores.chief_complaint.toFixed(2).padStart(6)} ${c.scores.vitals.toFixed(2).padStart(6)} ${c.scores.medications_f1.toFixed(2).padStart(6)} ${c.scores.diagnoses_f1.toFixed(2).padStart(6)} ${c.scores.plan_f1.toFixed(2).padStart(6)} ${c.scores.follow_up.toFixed(2).padStart(6)} ${String(c.hallucinations.length).padStart(6)}`
    );
  }

  console.log("");
}

main().catch(console.error);
