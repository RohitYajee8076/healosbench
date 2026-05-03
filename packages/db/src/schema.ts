import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const runs = sqliteTable("runs", {
  id: text("id").primaryKey(),
  strategy: text("strategy").notNull(),
  model: text("model").notNull(),
  prompt_hash: text("prompt_hash").notNull(),
  status: text("status").notNull().default("pending"),
  total_cases: integer("total_cases").notNull(),
  completed_cases: integer("completed_cases").notNull().default(0),
  aggregate_scores_json: text("aggregate_scores_json"),
  hallucination_count: integer("hallucination_count").notNull().default(0),
  schema_failure_count: integer("schema_failure_count").notNull().default(0),
  input_tokens: integer("input_tokens").notNull().default(0),
  output_tokens: integer("output_tokens").notNull().default(0),
  cache_read_input_tokens: integer("cache_read_input_tokens").notNull().default(0),
  cache_creation_input_tokens: integer("cache_creation_input_tokens").notNull().default(0),
  total_cost_usd: real("total_cost_usd").notNull().default(0),
  wall_time_ms: integer("wall_time_ms").notNull().default(0),
  created_at: text("created_at").notNull(),
});

export const caseResults = sqliteTable("case_results", {
  id: text("id").primaryKey(),
  run_id: text("run_id").notNull().references(() => runs.id),
  transcript_id: text("transcript_id").notNull(),
  status: text("status").notNull().default("pending"),
  scores_json: text("scores_json"),
  predicted_json: text("predicted_json"),
  gold_json: text("gold_json").notNull(),
  attempts_json: text("attempts_json").notNull().default("[]"),
  hallucinations_json: text("hallucinations_json").notNull().default("[]"),
  schema_valid: integer("schema_valid", { mode: "boolean" }).default(true),
  wall_time_ms: integer("wall_time_ms").notNull().default(0),
  input_tokens: integer("input_tokens").notNull().default(0),
  output_tokens: integer("output_tokens").notNull().default(0),
  cache_read_input_tokens: integer("cache_read_input_tokens").notNull().default(0),
  cache_creation_input_tokens: integer("cache_creation_input_tokens").notNull().default(0),
});

export type Run = typeof runs.$inferSelect;
export type NewRun = typeof runs.$inferInsert;
export type CaseResultRow = typeof caseResults.$inferSelect;
export type NewCaseResult = typeof caseResults.$inferInsert;
