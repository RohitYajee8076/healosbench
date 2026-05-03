import type { PromptStrategyModule } from "./index.js";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";

const systemPrompt = `You are a clinical data extraction system. Given a doctor-patient transcript, extract structured clinical information using the clinical_extraction tool.

Extract exactly:
- chief_complaint: The patient's primary reason for the visit
- vitals: Blood pressure (bp), heart rate (hr), temperature in Fahrenheit (temp_f), oxygen saturation (spo2). Use null if not mentioned.
- medications: Each medication with name, dose, frequency, and route. Normalize frequency (e.g. "twice daily" = "BID", "once daily" = "daily").
- diagnoses: Each diagnosis with a description and optional ICD-10 code if you can determine it.
- plan: Each distinct action item in the treatment plan.
- follow_up: The follow-up interval in days and the reason. Use null if not mentioned.

IMPORTANT: Only extract information explicitly stated in the transcript. Do NOT hallucinate or infer values not present in the text.`;

export const zeroShotStrategy: PromptStrategyModule = {
  name: "zero_shot",
  systemPrompt,
  buildMessages(transcript: string): MessageParam[] {
    return [
      {
        role: "user",
        content: `Extract structured clinical data from this transcript:\n\n${transcript}`,
      },
    ];
  },
};
