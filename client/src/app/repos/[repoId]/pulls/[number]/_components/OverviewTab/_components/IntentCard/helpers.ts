import type { IntentSource } from "@devdigest/shared";
import { RISK_KINDS, SHORT_SHA_LENGTH, type RiskKind } from "./constants";

export function toRiskKind(kind: string): RiskKind {
  return (RISK_KINDS as readonly string[]).includes(kind) ? (kind as RiskKind) : "other";
}

export function shortSha(sha: string | null): string {
  return sha ? sha.slice(0, SHORT_SHA_LENGTH) : "";
}

/** Visible text of a source: its title when known, else the ref. */
export function sourceLabel(source: IntentSource): string {
  return source.title || source.ref;
}

export function isSourceUsed(source: IntentSource): boolean {
  return source.status === "used";
}

/** Tooltip for failed/skipped sources: "failed: reason". */
export function sourceTooltip(source: IntentSource): string | undefined {
  if (isSourceUsed(source)) return source.ref;
  return source.reason ? `${source.status}: ${source.reason}` : source.status;
}

export function formatGeneratedAt(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString();
}
