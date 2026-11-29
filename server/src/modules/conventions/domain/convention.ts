/**
 * Convention entity: a house rule proposed from a repository, backed by lines of a real file,
 * and the user's decision about it.
 */

export const CONVENTION_STATUSES = ['pending', 'accepted', 'rejected'] as const;
export type ConventionStatus = (typeof CONVENTION_STATUSES)[number];

export const CONVENTION_LIMITS = { ruleChars: 500, categoryChars: 40 } as const;
export const DEFAULT_CATEGORY = 'general';

export interface Convention {
  id: string;
  rule: string;
  category: string;
  evidencePath: string;
  evidenceSnippet: string;
  startLine: number;
  endLine: number;
  /** Commit the evidence was read at; null when unknown. */
  evidenceSha: string | null;
  confidence: number;
  status: ConventionStatus;
  /** Always `status === 'accepted'`. */
  accepted: boolean;
}

export type NewConvention = Omit<Convention, 'id'>;

export interface ConventionScan {
  sampleCount: number;
  scannedAt: Date;
}

export interface ConventionEdit {
  rule?: string;
  status?: ConventionStatus;
}

/** The only way to change a convention: `status` and `accepted` stay in step. */
export function applyEdit(current: Convention, edit: ConventionEdit): Convention {
  const status = edit.status ?? current.status;
  return {
    ...current,
    rule: edit.rule ?? current.rule,
    status,
    accepted: status === 'accepted',
  };
}

export function isDecided(convention: Pick<Convention, 'status'>): boolean {
  return convention.status !== 'pending';
}

/** List order: confidence desc, path, id. */
export function compareConventions(a: Convention, b: Convention): number {
  return (
    b.confidence - a.confidence ||
    compareText(a.evidencePath, b.evidencePath) ||
    compareText(a.id, b.id)
  );
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
