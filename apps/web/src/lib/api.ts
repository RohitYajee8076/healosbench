const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8787";

export async function fetchRuns() {
  const res = await fetch(`${API_BASE}/api/v1/runs`, { cache: "no-store" });
  return res.json();
}

export async function fetchRun(id: string) {
  const res = await fetch(`${API_BASE}/api/v1/runs/${id}`, { cache: "no-store" });
  return res.json();
}

export async function createRun(body: {
  strategy: string;
  model?: string;
  force?: boolean;
}) {
  const res = await fetch(`${API_BASE}/api/v1/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

export async function resumeRun(id: string) {
  const res = await fetch(`${API_BASE}/api/v1/runs/${id}/resume`, {
    method: "POST",
  });
  return res.json();
}

export async function fetchCompare(runA: string, runB: string) {
  const res = await fetch(
    `${API_BASE}/api/v1/compare?run_a=${runA}&run_b=${runB}`,
    { cache: "no-store" }
  );
  return res.json();
}

export async function fetchTranscript(id: string) {
  const res = await fetch(`${API_BASE}/api/v1/transcripts/${id}`, { cache: "no-store" });
  return res.json();
}

export function streamRunProgress(runId: string, onEvent: (data: any) => void) {
  const es = new EventSource(`${API_BASE}/api/v1/runs/${runId}/stream`);
  es.addEventListener("case_complete", (e) => onEvent(JSON.parse(e.data)));
  es.addEventListener("run_complete", (e) => {
    onEvent(JSON.parse(e.data));
    es.close();
  });
  es.addEventListener("run_error", (e) => {
    onEvent(JSON.parse(e.data));
    es.close();
  });
  return () => es.close();
}
