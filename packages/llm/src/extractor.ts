import Anthropic from "@anthropic-ai/sdk";
import type { MessageParam, TextBlockParam, ContentBlockParam } from "@anthropic-ai/sdk/resources/messages.js";
import { getEnv } from "@healosbench/env";
import type { ClinicalExtraction, AttemptLog, TokenUsage } from "@healosbench/shared";
import { TOOL_DEFINITION } from "./tool-def.js";
import { getStrategy } from "./strategies/index.js";
import type { PromptStrategy } from "@healosbench/shared";
import Ajv from "ajv";
import { readFileSync } from "fs";
import { resolve } from "path";

const ajv = new Ajv({ allErrors: true, strict: false });

// Load and compile the JSON schema for validation
function getValidator() {
  const schemaPath = resolve(process.cwd(), "../../data/schema.json");
  let schemaContent: string;
  try {
    schemaContent = readFileSync(schemaPath, "utf-8");
  } catch {
    // Fallback for different working directories
    const altPath = resolve(process.cwd(), "data/schema.json");
    schemaContent = readFileSync(altPath, "utf-8");
  }
  const schema = JSON.parse(schemaContent);
  return ajv.compile(schema);
}

let _client: Anthropic | null = null;

function getClient(): Anthropic {
  if (_client) return _client;
  const env = getEnv();
  _client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    baseURL: env.ANTHROPIC_BASE_URL,
  });
  return _client;
}

export interface ExtractionResult {
  extraction: ClinicalExtraction | null;
  attempts: AttemptLog[];
  tokens: TokenUsage;
  schema_valid: boolean;
  wall_time_ms: number;
}

export async function extract(
  transcript: string,
  strategy: PromptStrategy,
  model: string,
  maxRetries: number = 3
): Promise<ExtractionResult> {
  const client = getClient();
  const strategyModule = getStrategy(strategy);
  const validate = getValidator();
  const startTime = Date.now();

  const attempts: AttemptLog[] = [];
  const totalTokens: TokenUsage = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  };

  let extraction: ClinicalExtraction | null = null;
  let schemaValid = false;

  // Build the system prompt with cache control
  const systemContent: TextBlockParam[] = [
    {
      type: "text",
      text: strategyModule.systemPrompt,
      cache_control: { type: "ephemeral" },
    } as any,
  ];

  let messages: MessageParam[] = strategyModule.buildMessages(transcript);

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await client.messages.create({
        model,
        max_tokens: 4096,
        system: systemContent as any,
        tools: [TOOL_DEFINITION],
        tool_choice: { type: "tool", name: "clinical_extraction" },
        messages,
      });

      // Track tokens
      const usage = response.usage as any;
      totalTokens.input_tokens += usage.input_tokens || 0;
      totalTokens.output_tokens += usage.output_tokens || 0;
      totalTokens.cache_read_input_tokens += usage.cache_read_input_tokens || 0;
      totalTokens.cache_creation_input_tokens += usage.cache_creation_input_tokens || 0;

      // Extract tool use result
      const toolUse = response.content.find((b) => b.type === "tool_use");
      if (!toolUse || toolUse.type !== "tool_use") {
        attempts.push({
          attempt,
          request_messages: messages,
          response: response.content,
          validation_errors: ["No tool_use block in response"],
          cache_read_tokens: usage.cache_read_input_tokens || 0,
          cache_creation_tokens: usage.cache_creation_input_tokens || 0,
        });
        continue;
      }

      const result = toolUse.input as ClinicalExtraction;

      // Validate against JSON schema
      const valid = validate(result);
      if (!valid) {
        const errors = validate.errors?.map(
          (e) => `${e.instancePath} ${e.message}`
        ) || ["Unknown validation error"];

        attempts.push({
          attempt,
          request_messages: messages,
          response: response.content,
          validation_errors: errors,
          cache_read_tokens: usage.cache_read_input_tokens || 0,
          cache_creation_tokens: usage.cache_creation_input_tokens || 0,
        });

        // Build retry messages with error feedback
        if (attempt < maxRetries) {
          messages = [
            ...strategyModule.buildMessages(transcript),
            {
              role: "assistant",
              content: response.content as ContentBlockParam[],
            },
            {
              role: "user",
              content: `The extraction had validation errors:\n${errors.join("\n")}\n\nPlease fix these errors and try again using the clinical_extraction tool.`,
            },
          ];
        }
        continue;
      }

      // Valid extraction
      extraction = result;
      schemaValid = true;
      attempts.push({
        attempt,
        request_messages: messages,
        response: response.content,
        validation_errors: null,
        cache_read_tokens: usage.cache_read_input_tokens || 0,
        cache_creation_tokens: usage.cache_creation_input_tokens || 0,
      });
      break;
    } catch (error: any) {
      // Handle rate limiting
      if (error?.status === 429) {
        const retryAfter = error.headers?.["retry-after"]
          ? parseInt(error.headers["retry-after"]) * 1000
          : 2000 * attempt;
        await new Promise((r) => setTimeout(r, retryAfter));
        // Don't count rate limit retries as attempts
        attempt--;
        continue;
      }
      attempts.push({
        attempt,
        request_messages: messages,
        response: { error: error.message },
        validation_errors: [`API error: ${error.message}`],
        cache_read_tokens: 0,
        cache_creation_tokens: 0,
      });
    }
  }

  return {
    extraction,
    attempts,
    tokens: totalTokens,
    schema_valid: schemaValid,
    wall_time_ms: Date.now() - startTime,
  };
}
