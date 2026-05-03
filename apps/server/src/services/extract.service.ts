import { extract as llmExtract } from "@healosbench/llm";
import type { PromptStrategy, ClinicalExtraction, AttemptLog, TokenUsage } from "@healosbench/shared";

export interface ExtractionResult {
  extraction: ClinicalExtraction | null;
  attempts: AttemptLog[];
  tokens: TokenUsage;
  schema_valid: boolean;
  wall_time_ms: number;
}

/**
 * Service wrapper around the LLM extractor.
 * Takes a transcript + strategy and returns structured clinical JSON.
 * Enforces tool use (no raw JSON.parse), retry-with-feedback (max 3), and prompt caching.
 */
export async function extractClinicalData(
  transcript: string,
  strategy: PromptStrategy,
  model: string = "claude-haiku-4-5-20251001",
  maxRetries: number = 3
): Promise<ExtractionResult> {
  return llmExtract(transcript, strategy, model, maxRetries);
}
