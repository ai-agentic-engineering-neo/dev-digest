import type { BriefGeneration, BriefStaleReason, PrRiskBrief } from '@devdigest/shared';
import { MAX_DESCRIPTION_CHARS } from '../constants.js';
import type { BriefRow, Deadline, FingerprintInput } from '../types.js';

/** Latest attempt as the API shows it; an expired lease reads as `failed`/`interrupted`, no write (AC-29). */
export function deriveLatestGeneration(row: BriefRow): BriefGeneration | null {
  if (!row.generationId || !row.status || !row.requestedAt) return null;
  const expired = (row.status === 'queued' || row.status === 'running') && !row.leaseActive;
  return {
    generation_id: row.generationId,
    status: expired ? 'failed' : row.status,
    error: expired ? 'interrupted' : row.error,
    requested_at: row.requestedAt.toISOString(),
    started_at: row.startedAt ? row.startedAt.toISOString() : null,
    finished_at: expired ? null : row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

/** AC-25 / AC-26: `head_changed` first, then `inputs_changed`; none when there is no brief. */
export function staleReasons(input: {
  brief: PrRiskBrief | null;
  prHeadSha: string;
  storedFingerprint: string | null;
  currentFingerprint: string | null;
}): BriefStaleReason[] {
  if (!input.brief) return [];
  const reasons: BriefStaleReason[] = [];
  if (input.brief.head_sha !== input.prHeadSha) reasons.push('head_changed');
  if (
    input.storedFingerprint !== null &&
    input.currentFingerprint !== null &&
    input.storedFingerprint !== input.currentFingerprint
  ) {
    reasons.push('inputs_changed');
  }
  return reasons;
}

/** Fixed-order JSON of the fingerprint components; finding pairs sorted (id, status). */
export function canonicalFingerprint(input: FingerprintInput): string {
  const findings = input.findingStatuses
    .map((f): [string, string] => [f.id, f.status])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return JSON.stringify([
    input.promptVersion,
    input.schemaVersion,
    input.headSha,
    input.filesHeadSha,
    input.intentHeadSha,
    input.intentGeneratedAt,
    input.title,
    input.descriptionExcerpt === null ? null : input.descriptionExcerpt.slice(0, MAX_DESCRIPTION_CHARS),
    [...input.issueTitles].sort(),
    input.blastIndexSha,
    findings,
    input.provider,
    input.model,
  ]);
}

/** The ONLY fingerprint entry point (D15): `sha256(canonicalFingerprint(input))`. */
export function computeBriefFingerprint(
  input: FingerprintInput,
  sha256: (text: string) => string,
): string {
  return sha256(canonicalFingerprint(input));
}

export function createDeadline(startMs: number, budgetMs: number): Deadline {
  const atMs = startMs + budgetMs;
  return { atMs, remainingMs: (nowMs: number) => Math.max(0, atMs - nowMs) };
}
