import { ROLE_ORDER, ROLE_RULES, type FileRole } from './constants.js';
import { pickLatestReviews } from './latest-reviews.js';

export interface ChangedFile {
  path: string;
  additions: number;
  deletions: number;
}

export interface ReviewFindings {
  agentId: string | null;
  kind: 'review' | 'summary';
  findings: { file: string; startLine: number; dismissed: boolean }[];
}

export interface SmartDiffPlan {
  groups: { role: FileRole; files: (ChangedFile & { findingLines: number[] })[] }[];
  totalLines: number;
}

export function classifyFile(path: string): FileRole {
  const rule = ROLE_RULES.find((r) => r.patterns.some((p) => p.test(path)));
  return rule?.role ?? 'core';
}

/**
 * `reviews` must be newest-first. Only the latest reviews count (see
 * `pickLatestReviews`); dismissed findings are left out.
 */
export function buildSmartDiff(files: ChangedFile[], reviews: ReviewFindings[]): SmartDiffPlan {
  const lines = new Map<string, Set<number>>();
  for (const review of pickLatestReviews(reviews)) {
    for (const f of review.findings) {
      if (f.dismissed) continue;
      lines.set(f.file, (lines.get(f.file) ?? new Set<number>()).add(f.startLine));
    }
  }
  const classified = files.map((f) => ({
    role: classifyFile(f.path),
    file: { ...f, findingLines: [...(lines.get(f.path) ?? [])].sort((a, b) => a - b) },
  }));
  return {
    groups: ROLE_ORDER.map((role) => ({
      role,
      files: classified.filter((c) => c.role === role).map((c) => c.file),
    })),
    totalLines: files.reduce((n, f) => n + f.additions + f.deletions, 0),
  };
}
