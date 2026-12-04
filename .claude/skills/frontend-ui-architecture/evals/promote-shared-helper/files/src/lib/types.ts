export type RunStatus = "queued" | "running" | "done" | "failed";
export type Run = { id: string; status: RunStatus; durationMs: number | null; attempts: number };
export type AgentStats = { runs: number; avgDurationMs: number | null; retriedRuns: number };
