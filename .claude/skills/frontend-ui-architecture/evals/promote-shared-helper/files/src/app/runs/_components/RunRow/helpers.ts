import type { RunStatus } from "@/lib/types";

/** 75_000 → "1m 15s", 4_000 → "4s", null → "—" */
export function formatDuration(ms: number | null): string {
  if (ms == null) return "—";
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

export function runStatusLabel(status: RunStatus): string {
  return status === "done" ? "Finished" : status === "failed" ? "Failed" : "In progress";
}
