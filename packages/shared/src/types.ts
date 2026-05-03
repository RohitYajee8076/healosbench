export interface Vitals {
  bp: string | null;
  hr: number | null;
  temp_f: number | null;
  spo2: number | null;
}

export interface Medication {
  name: string;
  dose: string;
  frequency: string;
  route: string;
}

export interface Diagnosis {
  description: string;
  icd10?: string | null;
}

export interface FollowUp {
  interval_days: number | null;
  reason: string | null;
}

export interface ClinicalExtraction {
  chief_complaint: string;
  vitals: Vitals;
  medications: Medication[];
  diagnoses: Diagnosis[];
  plan: string[];
  follow_up: FollowUp;
}

export type PromptStrategy = "zero_shot" | "few_shot" | "cot";

export type RunStatus = "pending" | "running" | "completed" | "failed" | "paused";

export type CaseStatus = "pending" | "running" | "completed" | "failed";

export interface FieldScores {
  chief_complaint: number;
  vitals: number;
  medications_precision: number;
  medications_recall: number;
  medications_f1: number;
  diagnoses_f1: number;
  plan_f1: number;
  follow_up: number;
}

export interface CaseResult {
  transcript_id: string;
  status: CaseStatus;
  scores: FieldScores | null;
  predicted: ClinicalExtraction | null;
  gold: ClinicalExtraction;
  attempts: AttemptLog[];
  hallucinations: string[];
  schema_valid: boolean;
  wall_time_ms: number;
  tokens: TokenUsage;
}

export interface AttemptLog {
  attempt: number;
  request_messages: unknown[];
  response: unknown;
  validation_errors: string[] | null;
  cache_read_tokens: number;
  cache_creation_tokens: number;
}

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export interface RunSummary {
  id: string;
  strategy: PromptStrategy;
  model: string;
  prompt_hash: string;
  status: RunStatus;
  total_cases: number;
  completed_cases: number;
  aggregate_scores: FieldScores | null;
  hallucination_count: number;
  schema_failure_count: number;
  total_tokens: TokenUsage;
  total_cost_usd: number;
  wall_time_ms: number;
  created_at: string;
}
