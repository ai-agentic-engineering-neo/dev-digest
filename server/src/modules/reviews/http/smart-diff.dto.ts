import type { SmartDiffResponse } from '@devdigest/shared';
import type { SmartDiffPlan } from '../domain/smart-diff.js';

export function toSmartDiffDto(plan: SmartDiffPlan): SmartDiffResponse {
  return {
    groups: plan.groups.map((g) => ({
      role: g.role,
      files: g.files.map((f) => ({
        path: f.path,
        additions: f.additions,
        deletions: f.deletions,
        finding_lines: f.findingLines,
      })),
    })),
    split_suggestion: { too_big: false, total_lines: plan.totalLines, proposed_splits: [] },
  };
}
