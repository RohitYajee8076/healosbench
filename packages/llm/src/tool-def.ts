import type { Tool } from "@anthropic-ai/sdk/resources/messages.js";

export const TOOL_DEFINITION: Tool = {
  name: "clinical_extraction",
  description:
    "Extract structured clinical data from a doctor-patient transcript. Return all fields as specified.",
  input_schema: {
    type: "object" as const,
    required: [
      "chief_complaint",
      "vitals",
      "medications",
      "diagnoses",
      "plan",
      "follow_up",
    ],
    properties: {
      chief_complaint: {
        type: "string",
        description: "The patient's primary reason for the visit",
      },
      vitals: {
        type: "object",
        properties: {
          bp: {
            type: ["string", "null"],
            description: "Blood pressure e.g. 120/80",
          },
          hr: { type: ["integer", "null"], description: "Heart rate in bpm" },
          temp_f: {
            type: ["number", "null"],
            description: "Temperature in Fahrenheit",
          },
          spo2: {
            type: ["integer", "null"],
            description: "Oxygen saturation %",
          },
        },
      },
      medications: {
        type: "array",
        items: {
          type: "object",
          required: ["name", "dose", "frequency", "route"],
          properties: {
            name: { type: "string" },
            dose: { type: "string" },
            frequency: { type: "string" },
            route: { type: "string" },
          },
        },
      },
      diagnoses: {
        type: "array",
        items: {
          type: "object",
          required: ["description"],
          properties: {
            description: { type: "string" },
            icd10: { type: ["string", "null"] },
          },
        },
      },
      plan: {
        type: "array",
        items: { type: "string" },
      },
      follow_up: {
        type: "object",
        properties: {
          interval_days: { type: ["integer", "null"] },
          reason: { type: ["string", "null"] },
        },
      },
    },
  },
};
