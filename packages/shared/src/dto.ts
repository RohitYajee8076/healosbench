import type { PromptStrategy, RunSummary, CaseResult, FieldScores } from "./types.js";

export interface CreateRunRequest {
  strategy: PromptStrategy;
  model?: string;
  dataset_filter?: string[];
  force?: boolean;
}

export interface CreateRunResponse {
  run_id: string;
  status: string;
}

export interface RunDetailResponse extends RunSummary {
  cases: CaseResult[];
}

export interface CompareRunsResponse {
  run_a: RunSummary;
  run_b: RunSummary;
  per_field_deltas: FieldScoreDeltas;
  per_case: CaseComparison[];
}

export interface FieldScoreDeltas {
  chief_complaint: { a: number; b: number; delta: number; winner: "a" | "b" | "tie" };
  vitals: { a: number; b: number; delta: number; winner: "a" | "b" | "tie" };
  medications_f1: { a: number; b: number; delta: number; winner: "a" | "b" | "tie" };
  diagnoses_f1: { a: number; b: number; delta: number; winner: "a" | "b" | "tie" };
  plan_f1: { a: number; b: number; delta: number; winner: "a" | "b" | "tie" };
  follow_up: { a: number; b: number; delta: number; winner: "a" | "b" | "tie" };
}

export interface CaseComparison {
  transcript_id: string;
  scores_a: FieldScores | null;
  scores_b: FieldScores | null;
}

export interface SSEProgressEvent {
  type: "case_complete" | "run_complete" | "run_error";
  run_id: string;
  transcript_id?: string;
  completed: number;
  total: number;
  scores?: FieldScores;
}
