import type { PromptStrategyModule } from "./index.js";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";

const systemPrompt = `You are a clinical data extraction system. Given a doctor-patient transcript, extract structured clinical information using the clinical_extraction tool.

Before extracting, think through each field step by step:

1. CHIEF COMPLAINT: Read the transcript and identify why the patient came in. Look for phrases like "presents with", "complains of", "here for", "reason for visit".

2. VITALS: Scan for explicit vital sign values. Look for:
   - BP/blood pressure (format as string like "120/80")
   - HR/heart rate/pulse (integer bpm)
   - Temp/temperature (number in Fahrenheit)
   - SpO2/oxygen saturation/O2 sat (integer percentage)
   If a vital is not mentioned, it MUST be null. Do not guess.

3. MEDICATIONS: Identify each medication mentioned. For each, find:
   - name: The drug name
   - dose: The dosage amount (e.g. "500mg", "10mg")
   - frequency: Normalize to standard abbreviations (daily, BID=twice daily, TID=three times daily, QID=four times daily, PRN=as needed, QHS=at bedtime)
   - route: oral, IV, topical, inhaled, subcutaneous, etc.
   Include both new prescriptions AND existing medications mentioned.

4. DIAGNOSES: Find all diagnoses, assessments, or impressions. For each:
   - description: The diagnosis text
   - icd10: Provide the ICD-10 code if you can determine it with confidence, otherwise null

5. PLAN: List each distinct action item. These are typically found after "Plan:", "Recommendations:", or in the assessment & plan section. Each item should be a separate string.

6. FOLLOW-UP: Look for follow-up instructions.
   - interval_days: Convert to integer days (e.g. "2 weeks" = 14, "1 month" = 30)
   - reason: Why they should follow up
   If no follow-up is mentioned, both should be null.

CRITICAL RULES:
- Only extract what is EXPLICITLY stated in the transcript
- Do NOT hallucinate medications, diagnoses, or vitals not mentioned
- If uncertain about a value, use null rather than guessing
- Use the clinical_extraction tool to provide your answer`;

export const cotStrategy: PromptStrategyModule = {
  name: "cot",
  systemPrompt,
  buildMessages(transcript: string): MessageParam[] {
    return [
      {
        role: "user",
        content: `Please carefully analyze this clinical transcript step by step, then extract the structured clinical data using the tool.\n\nTranscript:\n${transcript}`,
      },
    ];
  },
};
