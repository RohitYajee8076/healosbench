"use client";

import { useState, useEffect } from "react";
import { fetchRuns, createRun } from "@/lib/api";

interface Run {
  id: string;
  strategy: string;
  model: string;
  prompt_hash: string;
  status: string;
  total_cases: number;
  completed_cases: number;
  aggregate_scores: any;
  hallucination_count: number;
  schema_failure_count: number;
  total_cost_usd: number;
  wall_time_ms: number;
  created_at: string;
  total_tokens: any;
}

export default function RunsPage() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchRuns();
      setRuns(data);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    const interval = setInterval(load, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleCreate = async (strategy: string) => {
    setCreating(true);
    await createRun({ strategy, force: true });
    await load();
    setCreating(false);
  };

  const avgF1 = (scores: any) => {
    if (!scores) return "-";
    const fields = [
      scores.chief_complaint,
      scores.vitals,
      scores.medications_f1,
      scores.diagnoses_f1,
      scores.plan_f1,
      scores.follow_up,
    ];
    const avg = fields.reduce((a: number, b: number) => a + b, 0) / fields.length;
    return avg.toFixed(3);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Evaluation Runs</h1>
        <div className="flex gap-2">
          {(["zero_shot", "few_shot", "cot"] as const).map((s) => (
            <button
              key={s}
              onClick={() => handleCreate(s)}
              disabled={creating}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded text-sm font-medium"
            >
              Run {s}
            </button>
          ))}
        </div>
      </div>

      {loading && runs.length === 0 ? (
        <div className="text-gray-500">Loading...</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-800 text-gray-400">
                <th className="text-left py-3 px-2">Strategy</th>
                <th className="text-left py-3 px-2">Model</th>
                <th className="text-left py-3 px-2">Status</th>
                <th className="text-right py-3 px-2">Progress</th>
                <th className="text-right py-3 px-2">Avg Score</th>
                <th className="text-right py-3 px-2">Halluc.</th>
                <th className="text-right py-3 px-2">Schema Fail</th>
                <th className="text-right py-3 px-2">Cost</th>
                <th className="text-right py-3 px-2">Time</th>
                <th className="text-right py-3 px-2">Cache Reads</th>
                <th className="text-left py-3 px-2">Prompt</th>
                <th className="py-3 px-2"></th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr
                  key={run.id}
                  className="border-b border-gray-800/50 hover:bg-gray-900/50"
                >
                  <td className="py-3 px-2 font-mono">{run.strategy}</td>
                  <td className="py-3 px-2 text-gray-400 text-xs">
                    {run.model.split("-").slice(-1)[0]}
                  </td>
                  <td className="py-3 px-2">
                    <span
                      className={`px-2 py-0.5 rounded text-xs ${
                        run.status === "completed"
                          ? "bg-green-900 text-green-300"
                          : run.status === "running"
                          ? "bg-yellow-900 text-yellow-300"
                          : run.status === "failed"
                          ? "bg-red-900 text-red-300"
                          : "bg-gray-800 text-gray-400"
                      }`}
                    >
                      {run.status}
                    </span>
                  </td>
                  <td className="py-3 px-2 text-right">
                    {run.completed_cases}/{run.total_cases}
                  </td>
                  <td className="py-3 px-2 text-right font-mono">
                    {avgF1(run.aggregate_scores)}
                  </td>
                  <td className="py-3 px-2 text-right">
                    {run.hallucination_count}
                  </td>
                  <td className="py-3 px-2 text-right">
                    {run.schema_failure_count}
                  </td>
                  <td className="py-3 px-2 text-right">
                    ${run.total_cost_usd.toFixed(4)}
                  </td>
                  <td className="py-3 px-2 text-right">
                    {(run.wall_time_ms / 1000).toFixed(1)}s
                  </td>
                  <td className="py-3 px-2 text-right text-gray-400">
                    {run.total_tokens?.cache_read_input_tokens || 0}
                  </td>
                  <td className="py-3 px-2 font-mono text-xs text-gray-500">
                    {run.prompt_hash.slice(0, 8)}
                  </td>
                  <td className="py-3 px-2">
                    <a
                      href={`/run/${run.id}`}
                      className="text-blue-400 hover:text-blue-300 text-sm"
                    >
                      View
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
