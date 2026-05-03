import { describe, it, expect } from "bun:test";
import {
  tokenSetRatio,
  fuzzyMatch,
  scoreChiefComplaint,
  scoreVitals,
  scoreMedications,
  medsMatch,
  scoreDiagnoses,
  scorePlan,
  scoreFollowUp,
  evaluateCase,
  isGrounded,
  detectHallucinations,
} from "../services/evaluate.service.js";
import type { ClinicalExtraction, Medication } from "@healosbench/shared";

// --- Test 1: Fuzzy med matching ---
describe("Medication matching", () => {
  it("matches same medication with different casing", () => {
    const a: Medication = { name: "Lisinopril", dose: "10mg", frequency: "daily", route: "oral" };
    const b: Medication = { name: "lisinopril", dose: "10mg", frequency: "daily", route: "oral" };
    expect(medsMatch(a, b)).toBe(true);
  });

  it("matches medication with frequency normalization (BID vs twice daily)", () => {
    const a: Medication = { name: "Metformin", dose: "500mg", frequency: "BID", route: "oral" };
    const b: Medication = { name: "Metformin", dose: "500mg", frequency: "twice daily", route: "oral" };
    // BID normalizes to "bid" and "twice daily" also normalizes to "bid"
    expect(medsMatch(a, b)).toBe(true);
  });

  it("does not match different medications", () => {
    const a: Medication = { name: "Lisinopril", dose: "10mg", frequency: "daily", route: "oral" };
    const b: Medication = { name: "Metformin", dose: "500mg", frequency: "BID", route: "oral" };
    expect(medsMatch(a, b)).toBe(false);
  });

  it("does not match same name but different dose", () => {
    const a: Medication = { name: "Lisinopril", dose: "10mg", frequency: "daily", route: "oral" };
    const b: Medication = { name: "Lisinopril", dose: "20mg", frequency: "daily", route: "oral" };
    expect(medsMatch(a, b)).toBe(false);
  });
});

// --- Test 2: Set-based F1 correctness ---
describe("Set-based F1 scoring", () => {
  it("returns perfect score for identical medication sets", () => {
    const meds: Medication[] = [
      { name: "Aspirin", dose: "81mg", frequency: "daily", route: "oral" },
      { name: "Atorvastatin", dose: "40mg", frequency: "daily", route: "oral" },
    ];
    const result = scoreMedications(meds, meds);
    expect(result.precision).toBe(1);
    expect(result.recall).toBe(1);
    expect(result.f1).toBe(1);
  });

  it("computes correct F1 for partial overlap", () => {
    const predicted: Medication[] = [
      { name: "Aspirin", dose: "81mg", frequency: "daily", route: "oral" },
      { name: "Ibuprofen", dose: "400mg", frequency: "TID", route: "oral" },
    ];
    const gold: Medication[] = [
      { name: "Aspirin", dose: "81mg", frequency: "daily", route: "oral" },
      { name: "Metformin", dose: "500mg", frequency: "BID", route: "oral" },
    ];
    const result = scoreMedications(predicted, gold);
    // 1 TP out of 2 predicted, 1 TP out of 2 gold
    expect(result.precision).toBe(0.5);
    expect(result.recall).toBe(0.5);
    expect(result.f1).toBeCloseTo(0.5, 2);
  });

  it("handles empty sets", () => {
    expect(scoreMedications([], []).f1).toBe(1);
    expect(scoreMedications([], [{ name: "X", dose: "1mg", frequency: "daily", route: "oral" }]).f1).toBe(0);
  });
});

// --- Test 3: Hallucination detector ---
describe("Hallucination detection", () => {
  const transcript = "Patient presents with headache. BP 120/80. Started on Ibuprofen 400mg.";

  it("detects no hallucination for grounded values", () => {
    expect(isGrounded("headache", transcript)).toBe(true);
    expect(isGrounded("Ibuprofen", transcript)).toBe(true);
    expect(isGrounded("120/80", transcript)).toBe(true);
  });

  it("detects hallucinated values not in transcript", () => {
    expect(isGrounded("Amoxicillin", transcript)).toBe(false);
    expect(isGrounded("diabetes mellitus", transcript)).toBe(false);
  });

  it("detects hallucinated medications in full extraction", () => {
    const predicted: ClinicalExtraction = {
      chief_complaint: "headache",
      vitals: { bp: "120/80", hr: null, temp_f: null, spo2: null },
      medications: [
        { name: "Ibuprofen", dose: "400mg", frequency: "TID", route: "oral" },
        { name: "Amoxicillin", dose: "500mg", frequency: "TID", route: "oral" },
      ],
      diagnoses: [{ description: "headache" }],
      plan: ["Rest"],
      follow_up: { interval_days: null, reason: null },
    };
    const hallucinations = detectHallucinations(predicted, transcript);
    expect(hallucinations.some((h) => h.includes("Amoxicillin"))).toBe(true);
    expect(hallucinations.some((h) => h.includes("Ibuprofen"))).toBe(false);
  });
});

// --- Test 4: Vitals scoring with tolerance ---
describe("Vitals scoring", () => {
  it("gives perfect score for exact match", () => {
    const vitals = { bp: "120/80", hr: 72, temp_f: 98.6, spo2: 98 };
    expect(scoreVitals(vitals, vitals)).toBe(1);
  });

  it("tolerates temp_f within ±0.2", () => {
    const predicted = { bp: "120/80", hr: 72, temp_f: 98.7, spo2: 98 };
    const gold = { bp: "120/80", hr: 72, temp_f: 98.6, spo2: 98 };
    expect(scoreVitals(predicted, gold)).toBe(1);
  });

  it("fails temp_f outside tolerance", () => {
    const predicted = { bp: "120/80", hr: 72, temp_f: 99.0, spo2: 98 };
    const gold = { bp: "120/80", hr: 72, temp_f: 98.6, spo2: 98 };
    expect(scoreVitals(predicted, gold)).toBe(0.75);
  });

  it("handles null vitals correctly", () => {
    const predicted = { bp: null, hr: null, temp_f: null, spo2: null };
    const gold = { bp: null, hr: null, temp_f: null, spo2: null };
    expect(scoreVitals(predicted, gold)).toBe(1);
  });
});

// --- Test 5: Prompt hash stability ---
describe("Prompt hash", () => {
  it("produces consistent hash for same content", () => {
    const { createHash } = require("crypto");
    const getHash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
    const hash1 = getHash("test prompt content");
    const hash2 = getHash("test prompt content");
    expect(hash1).toBe(hash2);
  });

  it("produces different hash for different content", () => {
    const { createHash } = require("crypto");
    const getHash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
    const hash1 = getHash("prompt v6");
    const hash2 = getHash("prompt v7");
    expect(hash1).not.toBe(hash2);
  });
});

// --- Test 6: Chief complaint fuzzy matching ---
describe("Chief complaint scoring", () => {
  it("gives 1.0 for exact match", () => {
    expect(scoreChiefComplaint("persistent cough", "persistent cough")).toBe(1);
  });

  it("gives high score for similar text", () => {
    const score = scoreChiefComplaint(
      "persistent cough for 2 weeks",
      "persistent cough for two weeks"
    );
    expect(score).toBeGreaterThan(0.6);
  });
});

// --- Test 7: Follow-up scoring ---
describe("Follow-up scoring", () => {
  it("perfect score for exact match", () => {
    const fu = { interval_days: 14, reason: "reassess symptoms" };
    expect(scoreFollowUp(fu, fu)).toBe(1);
  });

  it("half score when interval matches but reason differs", () => {
    const predicted = { interval_days: 14, reason: "check blood work" };
    const gold = { interval_days: 14, reason: "reassess symptoms" };
    const score = scoreFollowUp(predicted, gold);
    expect(score).toBeGreaterThan(0.4);
    expect(score).toBeLessThan(0.8);
  });

  it("handles null follow-up", () => {
    expect(scoreFollowUp({ interval_days: null, reason: null }, { interval_days: null, reason: null })).toBe(1);
  });
});

// --- Test 8: Diagnoses F1 ---
describe("Diagnoses scoring", () => {
  it("perfect score for matching diagnoses", () => {
    const dx = [{ description: "Acute bronchitis", icd10: "J20.9" }];
    expect(scoreDiagnoses(dx, dx)).toBe(1);
  });

  it("fuzzy matches similar diagnoses", () => {
    const predicted = [{ description: "acute bronchitis" }];
    const gold = [{ description: "Acute Bronchitis", icd10: "J20.9" }];
    expect(scoreDiagnoses(predicted, gold)).toBe(1);
  });
});
