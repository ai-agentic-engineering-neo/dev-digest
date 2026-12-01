/**
 * Skill entity and its rules. A skill is a named markdown instruction (text only,
 * never executed) that agents insert into the review prompt.
 */

export const SKILL_TYPES = ['rubric', 'convention', 'security', 'custom'] as const;
export type SkillType = (typeof SKILL_TYPES)[number];

export type SkillSource = 'manual' | 'imported_url' | 'extracted' | 'community' | 'imported_file';

export const SKILL_LIMITS = {
  nameChars: 80,
  descriptionChars: 500,
  bodyChars: 32_000,
  noteChars: 200,
} as const;

export const INITIAL_SKILL_VERSION = 1;
export const INITIAL_VERSION_NOTE = 'Initial version';
const DEFAULT_EDIT_NOTE = 'Edited';

export interface Skill {
  id: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
  version: number;
  evidenceFiles: string[] | null;
}

/** An immutable snapshot of a skill body. */
export interface SkillVersion {
  version: number;
  body: string;
  note: string | null;
  createdAt: Date;
}

export type NewSkillVersion = Omit<SkillVersion, 'createdAt'>;

export type SkillChanges = Partial<
  Pick<Skill, 'name' | 'description' | 'type' | 'body' | 'enabled'>
>;

export interface SkillRevision {
  changes: SkillChanges & { version?: number };
  /** Set only when the body changed: the snapshot to append to the history. */
  snapshot: NewSkillVersion | null;
}

/** Only a changed body bumps the version; everything else is edited in place. */
export function reviseSkill(current: Skill, changes: SkillChanges, note?: string): SkillRevision {
  if (changes.body === undefined || changes.body === current.body) {
    return { changes, snapshot: null };
  }
  return newBodyRevision(current, changes, changes.body, note?.trim() || DEFAULT_EDIT_NOTE);
}

/** Restoring always appends a new version, so the history is never rewritten. */
export function restoreRevision(current: Skill, from: SkillVersion): SkillRevision {
  return newBodyRevision(current, {}, from.body, `Restored from v${from.version}`);
}

export function importNote(filename: string): string {
  return `Imported from ${filename}`.slice(0, SKILL_LIMITS.noteChars);
}

function newBodyRevision(
  current: Skill,
  changes: SkillChanges,
  body: string,
  note: string,
): SkillRevision {
  const version = current.version + 1;
  return { changes: { ...changes, body, version }, snapshot: { version, body, note } };
}
