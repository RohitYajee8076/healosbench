import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import * as schema from "./schema.js";
import { getEnv } from "@healosbench/env";

let _db: BunSQLiteDatabase<typeof schema> | null = null;
let _sqlite: Database | null = null;

export function getDb(): BunSQLiteDatabase<typeof schema> {
  if (_db) return _db;
  const env = getEnv();
  _sqlite = new Database(env.DATABASE_URL);
  _sqlite.exec("PRAGMA journal_mode = WAL;");
  _db = drizzle(_sqlite, { schema });
  return _db;
}

export function initDb(): void {
  const db = getDb();
  _sqlite!.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      strategy TEXT NOT NULL,
      model TEXT NOT NULL,
      prompt_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      total_cases INTEGER NOT NULL,
      completed_cases INTEGER NOT NULL DEFAULT 0,
      aggregate_scores_json TEXT,
      hallucination_count INTEGER NOT NULL DEFAULT 0,
      schema_failure_count INTEGER NOT NULL DEFAULT 0,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cache_read_input_tokens INTEGER NOT NULL DEFAULT 0,
      cache_creation_input_tokens INTEGER NOT NULL DEFAULT 0,
      total_cost_usd REAL NOT NULL DEFAULT 0,
      wall_time_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS case_results (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES runs(id),
      transcript_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      scores_json TEXT,
      predicted_json TEXT,
      gold_json TEXT NOT NULL,
      attempts_json TEXT NOT NULL DEFAULT '[]',
      hallucinations_json TEXT NOT NULL DEFAULT '[]',
      schema_valid INTEGER DEFAULT 1,
      wall_time_ms INTEGER NOT NULL DEFAULT 0,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cache_read_input_tokens INTEGER NOT NULL DEFAULT 0,
      cache_creation_input_tokens INTEGER NOT NULL DEFAULT 0
    );
  `);
}

export function closeDb(): void {
  if (_sqlite) {
    _sqlite.close();
    _sqlite = null;
    _db = null;
  }
}
