import type {
  ConventionCandidate,
  ConventionExtractResult,
  ConventionList,
  ConventionSkillDraft,
} from '@devdigest/shared';
import type { ExtractionOutcome } from '../application/extract-conventions.js';
import type { ConventionListing } from '../application/list-conventions.js';
import type { Convention } from '../domain/convention.js';
import type { SkillDraft } from '../domain/skill-draft.js';

export function toConventionDto(c: Convention): ConventionCandidate {
  return {
    id: c.id,
    rule: c.rule,
    category: c.category,
    evidence_path: c.evidencePath,
    evidence_snippet: c.evidenceSnippet,
    start_line: c.startLine,
    end_line: c.endLine,
    evidence_sha: c.evidenceSha,
    confidence: c.confidence,
    status: c.status,
    accepted: c.accepted,
  };
}

export function toConventionListDto({ items, scan }: ConventionListing): ConventionList {
  return {
    items: items.map(toConventionDto),
    scan: scan && { sample_count: scan.sampleCount, scanned_at: scan.scannedAt.toISOString() },
  };
}

export function toExtractResultDto(outcome: ExtractionOutcome): ConventionExtractResult {
  return { ...toConventionListDto(outcome), dropped: outcome.dropped };
}

export function toSkillDraftDto(draft: SkillDraft): ConventionSkillDraft {
  return {
    name: draft.name,
    description: draft.description,
    body: draft.body,
    convention_count: draft.conventionCount,
  };
}
