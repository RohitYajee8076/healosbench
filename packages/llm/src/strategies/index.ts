import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";
import type { PromptStrategy } from "@healosbench/shared";
import { zeroShotStrategy } from "./zero-shot.js";
import { fewShotStrategy } from "./few-shot.js";
import { cotStrategy } from "./cot.js";

export interface PromptStrategyModule {
  name: PromptStrategy;
  systemPrompt: string;
  buildMessages(transcript: string): MessageParam[];
}

const strategies: Record<PromptStrategy, PromptStrategyModule> = {
  zero_shot: zeroShotStrategy,
  few_shot: fewShotStrategy,
  cot: cotStrategy,
};

export function getStrategy(name: PromptStrategy): PromptStrategyModule {
  const s = strategies[name];
  if (!s) throw new Error(`Unknown strategy: ${name}`);
  return s;
}
