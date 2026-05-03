import type { PromptStrategyModule } from "./index.js";
import type { MessageParam } from "@anthropic-ai/sdk/resources/messages.js";

const systemPrompt = `You are a clinical data extraction system. Given a doctor-patient transcript, extract structured clinical information using the clinical_extraction tool.

Extract exactly:
- chief_complaint: The patient's primary reason for the visit
- vitals: Blood pressure (bp as string like "120/80"), heart rate (hr as integer), temperature in Fahrenheit (temp_f as number), oxygen saturation (spo2 as integer). Use null if not mentioned.
- medications: Each medication with name, dose, frequency (use standard abbreviations: daily, BID, TID, QID, PRN, etc.), and route (oral, IV, topical, inhaled, etc.)
- diagnoses: Each diagnosis with a description and optional ICD-10 code
- plan: Each distinct action item in the treatment plan
- follow_up: interval_days (integer) and reason (string). Use null if not mentioned.

IMPORTANT: Only extract information explicitly stated in the transcript. Do NOT hallucinate or infer values not present in the text.

Here are examples of correct extractions:

EXAMPLE 1:
Transcript: "Patient presents with persistent cough for 2 weeks. Vitals: BP 130/85, HR 78, Temp 99.1F, SpO2 97%. Started on Azithromycin 500mg daily oral for 5 days. Diagnosis: Acute bronchitis. Plan: Rest, increase fluids, return if symptoms worsen. Follow up in 7 days to reassess."

Correct extraction:
- chief_complaint: "persistent cough for 2 weeks"
- vitals: { bp: "130/85", hr: 78, temp_f: 99.1, spo2: 97 }
- medications: [{ name: "Azithromycin", dose: "500mg", frequency: "daily", route: "oral" }]
- diagnoses: [{ description: "Acute bronchitis", icd10: "J20.9" }]
- plan: ["Rest", "Increase fluid intake", "Return if symptoms worsen"]
- follow_up: { interval_days: 7, reason: "reassess symptoms" }

EXAMPLE 2:
Transcript: "Patient complains of knee pain after a fall. No vitals taken today. Prescribed Ibuprofen 400mg TID oral and applied topical Diclofenac gel. Assessment: Right knee contusion. Plan: Ice the knee 20 min every 2 hours, elevate leg, activity modification. Follow up in 2 weeks or sooner if pain worsens."

Correct extraction:
- chief_complaint: "knee pain after a fall"
- vitals: { bp: null, hr: null, temp_f: null, spo2: null }
- medications: [{ name: "Ibuprofen", dose: "400mg", frequency: "TID", route: "oral" }, { name: "Diclofenac gel", dose: "", frequency: "as directed", route: "topical" }]
- diagnoses: [{ description: "Right knee contusion", icd10: "S80.01" }]
- plan: ["Ice the knee 20 minutes every 2 hours", "Elevate leg", "Activity modification"]
- follow_up: { interval_days: 14, reason: "pain reassessment or sooner if pain worsens" }`;

export const fewShotStrategy: PromptStrategyModule = {
  name: "few_shot",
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
