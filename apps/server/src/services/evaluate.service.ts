import type {
  ClinicalExtraction,
  FieldScores,
  Medication,
  Diagnosis,
} from "@healosbench/shared";

// --- Fuzzy string matching utilities ---

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim();
}

function tokenize(s: string): Set<string> {
  return new Set(normalize(s).split(/\s+/).filter(Boolean));
}

/** Token-set ratio: Jaccard-like similarity on word tokens */
export function tokenSetRatio(a: string, b: string): number {
  const tokA = tokenize(a);
  const tokB = tokenize(b);
  if (tokA.size === 0 && tokB.size === 0) return 1;
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokA) {
    if (tokB.has(t)) intersection++;
  }
  const union = new Set([...tokA, ...tokB]).size;
  return intersection / union;
}

/** Levenshtein-based similarity for short strings */
function levenshteinSimilarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (na === nb) return 1;
  const maxLen = Math.max(na.length, nb.length);
  if (maxLen === 0) return 1;

  const matrix: number[][] = [];
  for (let i = 0; i <= na.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= nb.length; j++) {
    matrix[0][j] = j;
  }
  for (let i = 1; i <= na.length; i++) {
    for (let j = 1; j <= nb.length; j++) {
      const cost = na[i - 1] === nb[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return 1 - matrix[na.length][nb.length] / maxLen;
}

export function fuzzyMatch(a: string, b: string): number {
  return Math.max(tokenSetRatio(a, b), levenshteinSimilarity(a, b));
}

// --- Frequency normalization ---
const FREQ_MAP: Record<string, string> = {
  "once daily": "daily",
  "once a day": "daily",
  "qd": "daily",
  "every day": "daily",
  "twice daily": "bid",
  "twice a day": "bid",
  "two times daily": "bid",
  "2 times daily": "bid",
  "b.i.d.": "bid",
  "three times daily": "tid",
  "three times a day": "tid",
  "3 times daily": "tid",
  "t.i.d.": "tid",
  "four times daily": "qid",
  "four times a day": "qid",
  "4 times daily": "qid",
  "q.i.d.": "qid",
  "as needed": "prn",
  "p.r.n.": "prn",
  "at bedtime": "qhs",
  "every morning": "daily",
  "every night": "qhs",
  "every evening": "qhs",
  "every 4 hours": "q4h",
  "every 6 hours": "q6h",
  "every 8 hours": "q8h",
  "every 12 hours": "bid",
};

function normalizeFreq(freq: string): string {
  const lower = freq.toLowerCase().trim();
  return FREQ_MAP[lower] || lower;
}

function normalizeDose(dose: string): string {
  return dose.toLowerCase().replace(/\s+/g, "").trim();
}

// --- Per-field scoring ---

export function scoreChiefComplaint(
  predicted: string,
  gold: string
): number {
  return fuzzyMatch(predicted, gold);
}

export function scoreVitals(
  predicted: ClinicalExtraction["vitals"],
  gold: ClinicalExtraction["vitals"]
): number {
  const fields: (keyof ClinicalExtraction["vitals"])[] = [
    "bp",
    "hr",
    "temp_f",
    "spo2",
  ];
  let total = 0;
  let count = 0;

  for (const field of fields) {
    count++;
    const pVal = predicted?.[field];
    const gVal = gold?.[field];

    if (gVal === null || gVal === undefined) {
      total += pVal === null || pVal === undefined ? 1 : 0;
      continue;
    }

    if (pVal === null || pVal === undefined) {
      total += 0;
      continue;
    }

    if (field === "bp") {
      total += normalize(String(pVal)) === normalize(String(gVal)) ? 1 : 0;
    } else if (field === "temp_f") {
      total += Math.abs(Number(pVal) - Number(gVal)) <= 0.2 ? 1 : 0;
    } else {
      total += Number(pVal) === Number(gVal) ? 1 : 0;
    }
  }

  return count > 0 ? total / count : 1;
}

/** Check if two medications match */
export function medsMatch(a: Medication, b: Medication): boolean {
  const nameSim = fuzzyMatch(a.name, b.name);
  if (nameSim < 0.6) return false;

  const doseMatch =
    normalizeDose(a.dose) === normalizeDose(b.dose) ||
    fuzzyMatch(a.dose, b.dose) > 0.8;
  const freqMatch =
    normalizeFreq(a.frequency) === normalizeFreq(b.frequency);

  return doseMatch && freqMatch;
}

/** Set-based F1 for medications */
export function scoreMedications(
  predicted: Medication[],
  gold: Medication[]
): { precision: number; recall: number; f1: number } {
  if (predicted.length === 0 && gold.length === 0) {
    return { precision: 1, recall: 1, f1: 1 };
  }
  if (predicted.length === 0) return { precision: 0, recall: 0, f1: 0 };
  if (gold.length === 0) return { precision: 0, recall: 0, f1: 0 };

  const goldMatched = new Set<number>();
  let truePositives = 0;

  for (const pred of predicted) {
    for (let gi = 0; gi < gold.length; gi++) {
      if (!goldMatched.has(gi) && medsMatch(pred, gold[gi])) {
        truePositives++;
        goldMatched.add(gi);
        break;
      }
    }
  }

  const precision = truePositives / predicted.length;
  const recall = truePositives / gold.length;
  const f1 =
    precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;

  return { precision, recall, f1 };
}

/** Set-based F1 for diagnoses with ICD-10 bonus credit */
export function scoreDiagnoses(
  predicted: Diagnosis[],
  gold: Diagnosis[]
): number {
  if (predicted.length === 0 && gold.length === 0) return 1;
  if (predicted.length === 0 || gold.length === 0) return 0;

  const goldMatched = new Set<number>();
  let truePositives = 0;
  let icd10Bonus = 0;
  let icd10Possible = 0;

  for (const pred of predicted) {
    for (let gi = 0; gi < gold.length; gi++) {
      if (
        !goldMatched.has(gi) &&
        fuzzyMatch(pred.description, gold[gi].description) > 0.5
      ) {
        truePositives++;
        goldMatched.add(gi);
        // Bonus credit: if gold has an icd10 and predicted matches it
        if (gold[gi].icd10) {
          icd10Possible++;
          if (
            pred.icd10 &&
            pred.icd10.toLowerCase().replace(/\./g, "") ===
              gold[gi].icd10!.toLowerCase().replace(/\./g, "")
          ) {
            icd10Bonus++;
          }
        }
        break;
      }
    }
  }

  const precision = truePositives / predicted.length;
  const recall = truePositives / gold.length;
  const baseF1 =
    precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;

  // ICD-10 bonus: up to 10% boost on F1 based on ICD-10 match rate
  const icd10Rate = icd10Possible > 0 ? icd10Bonus / icd10Possible : 0;
  return Math.min(1, baseF1 + icd10Rate * 0.1);
}

/** Set-based F1 for plan items */
export function scorePlan(predicted: string[], gold: string[]): number {
  if (predicted.length === 0 && gold.length === 0) return 1;
  if (predicted.length === 0 || gold.length === 0) return 0;

  const goldMatched = new Set<number>();
  let truePositives = 0;

  for (const pred of predicted) {
    for (let gi = 0; gi < gold.length; gi++) {
      if (!goldMatched.has(gi) && fuzzyMatch(pred, gold[gi]) > 0.4) {
        truePositives++;
        goldMatched.add(gi);
        break;
      }
    }
  }

  const precision = truePositives / predicted.length;
  const recall = truePositives / gold.length;
  return precision + recall > 0
    ? (2 * precision * recall) / (precision + recall)
    : 0;
}

/** Score follow-up: exact on interval_days, fuzzy on reason */
export function scoreFollowUp(
  predicted: ClinicalExtraction["follow_up"],
  gold: ClinicalExtraction["follow_up"]
): number {
  let score = 0;
  let count = 0;

  // interval_days: exact match
  count++;
  if (
    predicted?.interval_days === gold?.interval_days ||
    (predicted?.interval_days == null && gold?.interval_days == null)
  ) {
    score++;
  }

  // reason: fuzzy match
  count++;
  if (predicted?.reason == null && gold?.reason == null) {
    score++;
  } else if (predicted?.reason && gold?.reason) {
    score += fuzzyMatch(predicted.reason, gold.reason);
  }

  return count > 0 ? score / count : 1;
}

/** Compute all field scores for a single case */
export function evaluateCase(
  predicted: ClinicalExtraction,
  gold: ClinicalExtraction
): FieldScores {
  const medScores = scoreMedications(predicted.medications, gold.medications);
  return {
    chief_complaint: scoreChiefComplaint(
      predicted.chief_complaint,
      gold.chief_complaint
    ),
    vitals: scoreVitals(predicted.vitals, gold.vitals),
    medications_precision: medScores.precision,
    medications_recall: medScores.recall,
    medications_f1: medScores.f1,
    diagnoses_f1: scoreDiagnoses(predicted.diagnoses, gold.diagnoses),
    plan_f1: scorePlan(predicted.plan, gold.plan),
    follow_up: scoreFollowUp(predicted.follow_up, gold.follow_up),
  };
}

/** Aggregate scores across all cases */
export function aggregateScores(cases: FieldScores[]): FieldScores {
  if (cases.length === 0) {
    return {
      chief_complaint: 0,
      vitals: 0,
      medications_precision: 0,
      medications_recall: 0,
      medications_f1: 0,
      diagnoses_f1: 0,
      plan_f1: 0,
      follow_up: 0,
    };
  }

  const sum: FieldScores = {
    chief_complaint: 0,
    vitals: 0,
    medications_precision: 0,
    medications_recall: 0,
    medications_f1: 0,
    diagnoses_f1: 0,
    plan_f1: 0,
    follow_up: 0,
  };

  for (const c of cases) {
    for (const key of Object.keys(sum) as (keyof FieldScores)[]) {
      sum[key] += c[key];
    }
  }

  for (const key of Object.keys(sum) as (keyof FieldScores)[]) {
    sum[key] /= cases.length;
  }

  return sum;
}

// --- Hallucination detection ---

/** Check if a value is grounded in the transcript text */
export function isGrounded(value: string, transcript: string): boolean {
  if (!value || value.length < 2) return true;
  const normTranscript = normalize(transcript);
  const normValue = normalize(value);

  // Direct substring check
  if (normTranscript.includes(normValue)) return true;

  // Check individual tokens (for multi-word values)
  const tokens = normValue.split(/\s+/);
  if (tokens.length > 1) {
    const foundTokens = tokens.filter((t) => t.length > 2 && normTranscript.includes(t));
    if (foundTokens.length / tokens.length >= 0.6) return true;
  }

  // Fuzzy substring check - slide a window
  if (normValue.length <= normTranscript.length) {
    for (let i = 0; i <= normTranscript.length - normValue.length + 10; i++) {
      const window = normTranscript.slice(i, i + normValue.length + 10);
      if (fuzzyMatch(normValue, window) > 0.7) return true;
    }
  }

  return false;
}

/** Detect hallucinated values in a prediction */
export function detectHallucinations(
  predicted: ClinicalExtraction,
  transcript: string
): string[] {
  const hallucinations: string[] = [];

  // Check chief complaint
  if (!isGrounded(predicted.chief_complaint, transcript)) {
    hallucinations.push(`chief_complaint: "${predicted.chief_complaint}"`);
  }

  // Check medication names
  for (const med of predicted.medications) {
    if (!isGrounded(med.name, transcript)) {
      hallucinations.push(`medication: "${med.name}"`);
    }
  }

  // Check diagnoses
  for (const dx of predicted.diagnoses) {
    if (!isGrounded(dx.description, transcript)) {
      hallucinations.push(`diagnosis: "${dx.description}"`);
    }
  }

  // Check plan items
  for (const item of predicted.plan) {
    if (!isGrounded(item, transcript)) {
      hallucinations.push(`plan: "${item}"`);
    }
  }

  return hallucinations;
}
