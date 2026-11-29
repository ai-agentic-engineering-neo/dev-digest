import type { Skill, SkillSource, SkillType, SkillVersion } from '@devdigest/shared';

/** Application ring: what the skill use cases need from storage, in contract types. */
export interface NewSkill {
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
  /** Files the skill was derived from (extracted skills). */
  evidenceFiles?: string[] | null;
}

export interface SkillPatch {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
  /** Set when the body changed: the new version number to record. */
  version?: number;
}

export interface SkillRepository {
  /** Skills with `agent_count`, newest first. */
  list(workspaceId: string): Promise<Skill[]>;
  getById(workspaceId: string, id: string): Promise<Skill | null>;
  /** Case-insensitive name lookup, for the per-workspace uniqueness rule. */
  findByName(workspaceId: string, name: string): Promise<Skill | null>;
  /** Inserts the skill and its first version row. */
  insert(values: NewSkill, version: number): Promise<Skill>;
  /** Updates the skill; when `patch.version` is set, also records that version. */
  update(workspaceId: string, id: string, patch: SkillPatch): Promise<Skill | null>;
  delete(workspaceId: string, id: string): Promise<boolean>;
  /** Version history, newest first. */
  listVersions(skillId: string): Promise<SkillVersion[]>;
  /** Runs `fn` atomically with a repository bound to the transaction. */
  transaction<T>(fn: (repo: SkillRepository) => Promise<T>): Promise<T>;
}

/** Read-only archive access; the port lives next to its adapter (type-only import). */
export type { ArchiveReader, ArchiveEntry } from '../../adapters/archive/index.js';
