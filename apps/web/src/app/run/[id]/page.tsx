"use client";

import { useState, useEffect, useMemo } from "react";
import { useParams } from "next/navigation";
import { fetchRun, fetchTranscript } from "@/lib/api";

/** Highlight predicted values that are grounded in the transcript */
function HighlightedTranscript({ text, predicted }: { text: string; predicted: any }) {
  const highlights = useMemo(() => {
    if (!predicted || !text) return [];
    const terms: string[] = [];
    if (predicted.chief_complaint) terms.push(predicted.chief_complaint);
    if (predicted.vitals?.bp) terms.push(predicted.vitals.bp);
    if (predicted.vitals?.hr != null) terms.push(String(predicted.vitals.hr));
    if (predicted.vitals?.temp_f != null) terms.push(String(predicted.vitals.temp_f));
    if (predicted.vitals?.spo2 != null) terms.push(String(predicted.vitals.spo2));
    for (const med of predicted.medications || []) {
      if (med.name) terms.push(med.name);
      if (med.dose) terms.push(med.dose);
    }
    for (const dx of predicted.diagnoses || []) {
      if (dx.description) terms.push(dx.description);
    }
    // Find all grounded spans
    const spans: { start: number; end: number }[] = [];
    const lowerText = text.toLowerCase();
    for (const term of terms) {
      if (term.length < 2) continue;
      const lowerTerm = term.toLowerCase();
      let idx = lowerText.indexOf(lowerTerm);
      while (idx !== -1) {
        spans.push({ start: idx, end: idx + lowerTerm.length });
        idx = lowerText.indexOf(lowerTerm, idx + 1);
      }
    }
    // Merge overlapping spans
    spans.sort((a, b) => a.start - b.start);
    const merged: { start: number; end: number }[] = [];
    for (const s of spans) {
      if (merged.length > 0 && s.start <= merged[merged.length - 1].end) {
        merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, s.end);
      } else {
        merged.push({ ...s });
      }
    }
    return merged;
  }, [text, predicted]);

  if (highlights.length === 0) {
    return <>{text}</>;
  }

  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const h of highlights) {
    if (h.start > last) parts.push(text.slice(last, h.start));
    parts.push(
      <span key={h.start} className="bg-green-800/50 text-green-200 rounded px-0.5">
        {text.slice(h.start, h.end)}
      </span>
    );
    last = h.end;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

interface CaseData {
  transcript_id: string;
  status: string;
  scores: any;
  predicted: any;
  gold: any;
  attempts: any[];
  hallucinations: string[];
  schema_valid: boolean;
  wall_time_ms: number;
  tokens: any;
}

export default function RunDetailPage() {
  const params = useParams();
  const runId = params.id as string;
  const [run, setRun] = useState<any>(null);
  const [cases, setCases] = useState<CaseData[]>([]);
  const [selectedCase, setSelectedCase] = useState<CaseData | null>(null);
  const [transcript, setTranscript] = useState<string>("");

  useEffect(() => {
    fetchRun(runId).then((data) => {
      setRun(data);
      setCases(data.cases || []);
    });
  }, [runId]);

  const openCase = async (c: CaseData) => {
    setSelectedCase(c);
    const t = await fetchTranscript(c.transcript_id);
    setTranscript(t.content || "");
  };

  if (!run) return <div className="text-gray-500">Loading...</div>;

  const scores = run.aggregate_scores;

  return (
    <div>
      <div className="mb-6">
        <a href="/" className="text-blue-400 text-sm hover:underline">
          &larr; Back to runs
        </a>
        <h1 className="text-2xl font-bold mt-2">
          Run: {run.strategy} / {run.model.split("-").slice(-1)[0]}
        </h1>
        <div className="flex gap-6 mt-3 text-sm text-gray-400">
          <span>Status: <span className="text-white">{run.status}</span></span>
          <span>Cases: <span className="text-white">{run.completed_cases}/{run.total_cases}</span></span>
          <span>Cost: <span className="text-white">${run.total_cost_usd?.toFixed(4)}</span></span>
          <span>Time: <span className="text-white">{(run.wall_time_ms / 1000).toFixed(1)}s</span></span>
          <span>Prompt: <span className="font-mono text-white">{run.prompt_hash?.slice(0, 8)}</span></span>
        </div>
      </div>

      {/* Aggregate scores */}
      {scores && (
        <div className="grid grid-cols-4 gap-3 mb-6">
          {Object.entries(scores).map(([key, val]) => (
            <div key={key} className="bg-gray-900 rounded p-3">
              <div className="text-xs text-gray-400">{key.replace(/_/g, " ")}</div>
              <div className="text-xl font-mono mt-1">
                {typeof val === "number" ? (val as number).toFixed(3) : "-"}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Token stats */}
      <div className="flex gap-4 mb-6 text-xs text-gray-400">
        <span>Input: {run.total_tokens?.input_tokens}</span>
        <span>Output: {run.total_tokens?.output_tokens}</span>
        <span>Cache read: {run.total_tokens?.cache_read_input_tokens}</span>
        <span>Cache write: {run.total_tokens?.cache_creation_input_tokens}</span>
        <span>Hallucinations: {run.hallucination_count}</span>
        <span>Schema failures: {run.schema_failure_count}</span>
      </div>

      <div className="flex gap-6">
        {/* Cases table */}
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-800 text-gray-400">
                <th className="text-left py-2 px-2">Case</th>
                <th className="text-right py-2 px-2">CC</th>
                <th className="text-right py-2 px-2">Vitals</th>
                <th className="text-right py-2 px-2">Med F1</th>
                <th className="text-right py-2 px-2">Dx F1</th>
                <th className="text-right py-2 px-2">Plan</th>
                <th className="text-right py-2 px-2">F/U</th>
                <th className="text-right py-2 px-2">Halluc</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => (
                <tr
                  key={c.transcript_id}
                  onClick={() => openCase(c)}
                  className="border-b border-gray-800/50 hover:bg-gray-900/50 cursor-pointer"
                >
                  <td className="py-2 px-2 font-mono text-xs">
                    {c.transcript_id}
                  </td>
                  {c.scores ? (
                    <>
                      <td className="py-2 px-2 text-right">{c.scores.chief_complaint.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right">{c.scores.vitals.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right">{c.scores.medications_f1.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right">{c.scores.diagnoses_f1.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right">{c.scores.plan_f1.toFixed(2)}</td>
                      <td className="py-2 px-2 text-right">{c.scores.follow_up.toFixed(2)}</td>
                    </>
                  ) : (
                    <td colSpan={6} className="py-2 px-2 text-gray-500">{c.status}</td>
                  )}
                  <td className="py-2 px-2 text-right text-yellow-400">
                    {c.hallucinations?.length || 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Case detail panel */}
        {selectedCase && (
          <div className="w-[600px] border-l border-gray-800 pl-6 max-h-[80vh] overflow-y-auto">
            <h3 className="text-lg font-bold mb-3">
              {selectedCase.transcript_id}
            </h3>

            {/* Transcript with grounding highlights */}
            <div className="mb-4">
              <h4 className="text-sm font-bold text-gray-400 mb-1">
                Transcript <span className="text-green-400 font-normal">(green = grounded values)</span>
              </h4>
              <pre className="bg-gray-900 p-3 rounded text-xs whitespace-pre-wrap max-h-48 overflow-y-auto">
                <HighlightedTranscript text={transcript} predicted={selectedCase.predicted} />
              </pre>
            </div>

            {/* Side-by-side diff */}
            <div className="grid grid-cols-2 gap-3 mb-4">
              <div>
                <h4 className="text-sm font-bold text-green-400 mb-1">Gold</h4>
                <pre className="bg-gray-900 p-3 rounded text-xs whitespace-pre-wrap max-h-64 overflow-y-auto">
                  {JSON.stringify(selectedCase.gold, null, 2)}
                </pre>
              </div>
              <div>
                <h4 className="text-sm font-bold text-blue-400 mb-1">Predicted</h4>
                <pre className="bg-gray-900 p-3 rounded text-xs whitespace-pre-wrap max-h-64 overflow-y-auto">
                  {JSON.stringify(selectedCase.predicted, null, 2)}
                </pre>
              </div>
            </div>

            {/* Hallucinations */}
            {selectedCase.hallucinations?.length > 0 && (
              <div className="mb-4">
                <h4 className="text-sm font-bold text-yellow-400 mb-1">
                  Hallucinations
                </h4>
                <ul className="text-xs text-yellow-200">
                  {selectedCase.hallucinations.map((h, i) => (
                    <li key={i} className="mb-1">- {h}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* LLM Trace */}
            <div>
              <h4 className="text-sm font-bold text-gray-400 mb-1">
                LLM Trace ({selectedCase.attempts?.length || 0} attempts)
              </h4>
              {selectedCase.attempts?.map((a, i) => (
                <div key={i} className="bg-gray-900 p-3 rounded mb-2 text-xs">
                  <div className="text-gray-400 mb-1">
                    Attempt {a.attempt} | Cache read: {a.cache_read_tokens} | Cache write: {a.cache_creation_tokens}
                  </div>
                  {a.validation_errors && (
                    <div className="text-red-400">
                      Errors: {a.validation_errors.join(", ")}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
