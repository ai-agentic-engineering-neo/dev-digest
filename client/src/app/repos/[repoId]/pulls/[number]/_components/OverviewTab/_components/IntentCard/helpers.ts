import type { IntentSource, PrIntentRecord } from "@devdigest/shared";
import { KINDS_WITH_REF } from "./constants";

/** First 7 chars of a commit SHA. */
export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

/** Stale when the server says so, or when the PR head moved since the intent was derived. */
export function isStale(record: PrIntentRecord, headSha: string): boolean {
  if (record.stale) return true;
  return !!record.head_sha && record.head_sha !== headSha;
}

/** Sources that fed the classifier vs. ones that were only referenced. */
export function splitSources(sources: IntentSource[] | null | undefined): {
  used: IntentSource[];
  notFetched: IntentSource[];
  unreachable: IntentSource[];
} {
  const list = sources ?? [];
  return {
    used: list.filter((s) => s.status === "used" || s.status === "truncated"),
    notFetched: list.filter((s) => s.status === "not_fetched"),
    unreachable: list.filter((s) => s.status === "unreachable"),
  };
}

/** Whether a source label should include its ref ("issue #12", "spec docs/rl.md"). */
export function showsRef(source: IntentSource): boolean {
  return KINDS_WITH_REF.includes(source.kind);
}

/** "0.62" — or "" when the score is unknown (intents stored before M3). */
export function formatScore(score: number | null | undefined): string {
  return score == null || !Number.isFinite(score) ? "" : score.toFixed(2);
}
