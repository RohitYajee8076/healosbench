"use client";

import { useState, useEffect } from "react";
import { fetchRuns, fetchCompare } from "@/lib/api";

interface Run {
  id: string;
  strategy: string;
  model: string;
  status: string;
  aggregate_scores: any;
}

interface Delta {
  a: number;
  b: number;
  delta: number;
  winner: "a" | "b" | "tie";
}

export default function ComparePage() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [runA, setRunA] = useState("");
  const [runB, setRunB] = useState("");
  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchRuns().then((data) => {
      const completed = data.filter((r: Run) => r.status === "completed");
      setRuns(completed);
    });
  }, []);

  const handleCompare = async () => {
    if (!runA || !runB || runA === runB) return;
    setLoading(true);
    const data = await fetchCompare(runA, runB);
    setComparison(data);
    setLoading(false);
  };

  const getRunLabel = (run: Run) =>
    `${run.strategy} (${run.id.slice(0, 8)})`;

  const DeltaRow = ({ field, delta }: { field: string; delta: Delta }) => {
    const color =
      delta.winner === "a"
        ? "text-green-400"
        : delta.winner === "b"
        ? "text-red-400"
        : "text-gray-400";
    const bg =
      delta.winner === "a"
        ? "bg-green-900/20"
        : delta.winner === "b"
        ? "bg-red-900/20"
        : "";

    return (
      <tr className={`border-b border-gray-800/50 ${bg}`}>
        <td className="py-3 px-3 font-medium">{field.replace(/_/g, " ")}</td>
        <td className="py-3 px-3 text-right font-mono">{delta.a.toFixed(3)}</td>
        <td className="py-3 px-3 text-right font-mono">{delta.b.toFixed(3)}</td>
        <td className={`py-3 px-3 text-right font-mono font-bold ${color}`}>
          {delta.delta > 0 ? "+" : ""}
          {delta.delta.toFixed(3)}
        </td>
        <td className={`py-3 px-3 text-center font-bold ${color}`}>
          {delta.winner === "a"
            ? "A wins"
            : delta.winner === "b"
            ? "B wins"
            : "Tie"}
        </td>
      </tr>
    );
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Compare Runs</h1>

      {/* Selectors */}
      <div className="flex gap-4 mb-6 items-end">
        <div>
          <label className="text-sm text-gray-400 block mb-1">Run A</label>
          <select
            aria-label="Select Run A"
            value={runA}
            onChange={(e) => setRunA(e.target.value)}
            className="bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm"
          >
            <option value="">Select run...</option>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {getRunLabel(r)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-sm text-gray-400 block mb-1">Run B</label>
          <select
            aria-label="Select Run B"
            value={runB}
            onChange={(e) => setRunB(e.target.value)}
            className="bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm"
          >
            <option value="">Select run...</option>
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {getRunLabel(r)}
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={handleCompare}
          disabled={!runA || !runB || runA === runB || loading}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded text-sm font-medium"
        >
          Compare
        </button>
      </div>

      {comparison && (
        <div>
          {/* Summary header */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            <div className="bg-gray-900 rounded p-4">
              <div className="text-sm text-green-400 font-bold">Run A</div>
              <div className="text-lg font-mono">
                {comparison.run_a.strategy}
              </div>
              <div className="text-xs text-gray-400 mt-1">
                Cost: ${comparison.run_a.total_cost_usd.toFixed(4)} | Time:{" "}
                {(comparison.run_a.wall_time_ms / 1000).toFixed(1)}s
              </div>
            </div>
            <div className="bg-gray-900 rounded p-4">
              <div className="text-sm text-red-400 font-bold">Run B</div>
              <div className="text-lg font-mono">
                {comparison.run_b.strategy}
              </div>
              <div className="text-xs text-gray-400 mt-1">
                Cost: ${comparison.run_b.total_cost_usd.toFixed(4)} | Time:{" "}
                {(comparison.run_b.wall_time_ms / 1000).toFixed(1)}s
              </div>
            </div>
          </div>

          {/* Per-field deltas table */}
          <h2 className="text-lg font-bold mb-3">
            Per-Field Score Comparison
          </h2>
          <table className="w-full text-sm mb-8">
            <thead>
              <tr className="border-b border-gray-700 text-gray-400">
                <th className="text-left py-3 px-3">Field</th>
                <th className="text-right py-3 px-3">Run A</th>
                <th className="text-right py-3 px-3">Run B</th>
                <th className="text-right py-3 px-3">Delta (A-B)</th>
                <th className="text-center py-3 px-3">Winner</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(comparison.per_field_deltas).map(
                ([field, delta]) => (
                  <DeltaRow key={field} field={field} delta={delta as Delta} />
                )
              )}
            </tbody>
          </table>

          {/* Per-case comparison */}
          <h2 className="text-lg font-bold mb-3">Per-Case Breakdown</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-700 text-gray-400">
                  <th className="text-left py-2 px-2">Case</th>
                  <th className="text-right py-2 px-2">A: CC</th>
                  <th className="text-right py-2 px-2">B: CC</th>
                  <th className="text-right py-2 px-2">A: Med</th>
                  <th className="text-right py-2 px-2">B: Med</th>
                  <th className="text-right py-2 px-2">A: Dx</th>
                  <th className="text-right py-2 px-2">B: Dx</th>
                  <th className="text-right py-2 px-2">A: Plan</th>
                  <th className="text-right py-2 px-2">B: Plan</th>
                </tr>
              </thead>
              <tbody>
                {comparison.per_case?.map((c: any) => {
                  const sa = c.scores_a;
                  const sb = c.scores_b;
                  return (
                    <tr
                      key={c.transcript_id}
                      className="border-b border-gray-800/50 hover:bg-gray-900/50"
                    >
                      <td className="py-2 px-2 font-mono">
                        {c.transcript_id}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sa?.chief_complaint?.toFixed(2) || "-"}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sb?.chief_complaint?.toFixed(2) || "-"}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sa?.medications_f1?.toFixed(2) || "-"}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sb?.medications_f1?.toFixed(2) || "-"}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sa?.diagnoses_f1?.toFixed(2) || "-"}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sb?.diagnoses_f1?.toFixed(2) || "-"}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sa?.plan_f1?.toFixed(2) || "-"}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {sb?.plan_f1?.toFixed(2) || "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
