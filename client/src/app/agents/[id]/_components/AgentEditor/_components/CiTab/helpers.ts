import type { CiFailOn, CiRunStatus } from "@devdigest/shared";

export const FAIL_ON_SEGMENTS = ["critical", "warning", "never"] as const;
export type FailOnSegment = (typeof FAIL_ON_SEGMENTS)[number];

/** Segment shown as selected; the legacy `any` value selects none (REQ-41). */
export function failOnSegment(value: CiFailOn): FailOnSegment | null {
  return value === "any" ? null : value;
}

export type RelativeTime = { key: "now" | "minutes" | "hours" | "days"; n: number };

/** Relative time of `iso` against an injected `now` (ms). */
export function relativeTime(iso: string, now: number): RelativeTime {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60_000);
  if (min < 1) return { key: "now", n: 0 };
  if (min < 60) return { key: "minutes", n: min };
  const hours = Math.floor(min / 60);
  if (hours < 24) return { key: "hours", n: hours };
  return { key: "days", n: Math.floor(hours / 24) };
}

export const STATUS_COLOR: Record<CiRunStatus, string> = {
  succeeded: "var(--ok)",
  no_findings: "var(--ok)",
  failed: "var(--danger, #e5484d)",
  running: "var(--accent)",
};
