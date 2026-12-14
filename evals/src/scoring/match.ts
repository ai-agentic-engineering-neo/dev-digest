/**
 * Deterministic match rule between an expectation and a reported finding. Mirrors the server's
 * scoring (server/src/modules/eval/scoring.ts); both run the shared `match-vectors.json`.
 */

export type Expectation =
  | { kind: "must_find" | "must_not_flag"; file: string; start_line: number; end_line: number }
  | { kind: "must_not_flag"; scope: "whole_diff" };

export interface FindingRange {
  file: string;
  start_line: number;
  end_line: number;
}

/** Strips exactly one leading `./`. */
export function normalizePath(p: string): string {
  return p.startsWith("./") ? p.slice(2) : p;
}

export function matches(e: Expectation, f: FindingRange): boolean {
  if ("scope" in e) return true;
  if (normalizePath(e.file) !== normalizePath(f.file)) return false;
  const lo = Math.min(f.start_line, f.end_line);
  const hi = Math.max(f.start_line, f.end_line);
  return lo <= e.end_line && e.start_line <= hi;
}

export function anyMatch(e: Expectation, findings: FindingRange[]): boolean {
  return findings.some((f) => matches(e, f));
}
