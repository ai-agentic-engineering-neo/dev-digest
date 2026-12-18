import { BRIEF_PROMPT_VERSION, BRIEF_SCHEMA_VERSION, MAX_DESCRIPTION_CHARS } from './constants.js';
import type { BriefPrRow, FindingStatusRow, FingerprintInput, StoredIntentView } from './types.js';

/**
 * Builds the AC-26 `FingerprintInput` from the repository reads. Shared by the runner and
 * `BriefService.getState` (D15) so the stored and the current fingerprint can never drift;
 * the hash itself is always `computeBriefFingerprint`. Pure.
 */
export function buildFingerprintInput(parts: {
  pr: Pick<BriefPrRow, 'title' | 'body' | 'headSha' | 'filesHeadSha'>;
  intent: StoredIntentView | null;
  blastIndexSha: string | null;
  findingStatuses: FindingStatusRow[];
  /** The feature-model choice (`ModelResolver.choose`), not the fallback actually built. */
  choice: { provider: string; model: string };
}): FingerprintInput {
  const { pr, intent } = parts;
  return {
    promptVersion: BRIEF_PROMPT_VERSION,
    schemaVersion: BRIEF_SCHEMA_VERSION,
    headSha: pr.headSha,
    filesHeadSha: pr.filesHeadSha,
    intentHeadSha: intent?.head_sha ?? null,
    title: pr.title,
    descriptionExcerpt: pr.body === null ? null : pr.body.slice(0, MAX_DESCRIPTION_CHARS),
    intentGeneratedAt: intent?.generated_at ?? null,
    issueTitles: intent?.issueTitles ?? [],
    blastIndexSha: parts.blastIndexSha,
    findingStatuses: parts.findingStatuses,
    provider: parts.choice.provider,
    model: parts.choice.model,
  };
}
