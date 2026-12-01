export interface MonitoredExperiment {
  version: 1;
  id: string;
  title: string;
  notebookId?: string;
  cellId?: string;
  status: "working" | "complete" | "failed" | "cancelled";
  startedAt: string;
  updatedAt: string;
  completed?: number;
  total?: number;
  message?: string;
  metrics?: Record<string, number>;
  history?: { at: string; metrics: Record<string, number> }[];
  logs?: string[];
  location?: "this-device" | "paired-device";
}
export function validMonitor(value: unknown): value is MonitoredExperiment {
  const v = value as MonitoredExperiment;
  const text = (x: unknown, n: number) => typeof x === "string" && x.length <= n;
  const metrics = (x: unknown) => x !== null && typeof x === "object" && !Array.isArray(x)
    && Object.keys(x).length <= 8 && Object.entries(x).every(([k, v]) => text(k, 60) && typeof v === "number" && Number.isFinite(v));
  return Boolean(v && v.version === 1 && text(v.id, 80) && /^[a-zA-Z0-9_-]+$/.test(v.id)
    && text(v.title, 160) && ["working", "complete", "failed", "cancelled"].includes(v.status)
    && [v.startedAt, v.updatedAt].every(x => text(x, 40) && Number.isFinite(Date.parse(x)))
    && [v.notebookId, v.cellId].every(x => x === undefined || text(x, 100) && /^[a-zA-Z0-9_-]+$/.test(x))
    && [v.completed, v.total].every(x => x === undefined || typeof x === "number" && Number.isFinite(x) && x >= 0)
    && (v.message === undefined || text(v.message, 500)) && (v.metrics === undefined || metrics(v.metrics))
    && (v.logs === undefined || Array.isArray(v.logs) && v.logs.length <= 20 && v.logs.every(x => text(x, 500)))
    && (v.history === undefined || Array.isArray(v.history) && v.history.length <= 60
      && v.history.every(x => x && text(x.at, 40) && Number.isFinite(Date.parse(x.at)) && metrics(x.metrics))));
}
export function monitorProgress(run: MonitoredExperiment) {
  return run.total && run.completed !== undefined ? Math.min(1, run.completed / run.total) : undefined;
}
export function monitorAge(run: MonitoredExperiment, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(run.updatedAt)) / 1000));
  return seconds < 60 ? `${seconds}s ago` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ago` : `${Math.floor(seconds / 3600)}h ago`;
}
