import type { UnitOfWork } from '../../../kernel/ports.js';
import type { NewSkillVersion, Skill, SkillChanges, SkillVersion } from '../domain/skill.js';
import type { FindingTally } from '../domain/stats.js';
import type { ArchiveEntry } from '../domain/skill-import.js';

export type NewSkill = Omit<Skill, 'id' | 'evidenceFiles'>;

export interface SkillRepository {
  /** Serialize writers of a workspace until the transaction ends (name + version checks). */
  lockForWrite(workspaceId: string): Promise<void>;
  list(workspaceId: string): Promise<Skill[]>;
  findById(workspaceId: string, id: string): Promise<Skill | null>;
  findByName(workspaceId: string, name: string): Promise<Skill | null>;
  /** The subset of `ids` that belongs to the workspace. */
  existingIds(workspaceId: string, ids: string[]): Promise<string[]>;
  insert(workspaceId: string, skill: NewSkill): Promise<Skill>;
  update(
    workspaceId: string,
    id: string,
    changes: SkillChanges & { version?: number },
  ): Promise<Skill | null>;
  /** Links, versions and run snapshots cascade. */
  delete(workspaceId: string, id: string): Promise<boolean>;
  addVersion(workspaceId: string, skillId: string, version: NewSkillVersion): Promise<void>;
  /** Newest first. */
  listVersions(workspaceId: string, skillId: string): Promise<SkillVersion[]>;
  findVersion(workspaceId: string, skillId: string, version: number): Promise<SkillVersion | null>;
}

/** Kernel UnitOfWork bound to this module's repositories. */
export type SkillsUnitOfWork = UnitOfWork<{ skills: SkillRepository }>;

/** Of the `done` runs of the agents a skill is linked to, how many had it in the prompt. */
export interface PullCount {
  skillId: string;
  runs: number;
  pulled: number;
}

/** Read model over agents, runs, reviews and findings (read-side exception). */
export interface SkillStatsReadModel {
  /** Agents the skill is linked to now. */
  usedBy(workspaceId: string, skillId: string): Promise<{ id: string; name: string }[]>;
  usedByCounts(workspaceId: string): Promise<{ skillId: string; agents: number }[]>;
  /** All skills of the workspace, or only `skillId`. */
  pullCounts(workspaceId: string, since: Date, skillId?: string): Promise<PullCount[]>;
  findingTallies(workspaceId: string, since: Date, skillId?: string): Promise<FindingTally[]>;
}

export interface TokenCounter {
  count(text: string): number;
}

/** Lists a zip archive without decompressing anything. */
export interface ArchiveReader {
  list(data: Uint8Array, maxEntries: number): ArchiveEntry[];
}
