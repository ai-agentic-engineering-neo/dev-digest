import type {
  Skill,
  SkillSource,
  SkillType,
  SkillVersion,
  SkillVersionSummary,
} from '@devdigest/shared';

/**
 * Ports the skills use cases need. `SkillRepository` (Drizzle) implements
 * `SkillStore`; the fflate adapter implements `ArchiveReader`.
 */

export interface NewSkill {
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
}

export interface SkillPatch {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
  /** When set, the row gets this version and its body is snapshotted. */
  version?: number;
}

/** A skill as it enters the prompt (link.enabled AND skill.enabled, in link order). */
export interface AgentSkillBlock {
  id: string;
  name: string;
  description: string;
  body: string;
  version: number;
}

export interface SkillStore {
  /** All workspace skills with `agent_count`, newest first. */
  list(workspaceId: string): Promise<Skill[]>;
  getById(workspaceId: string, id: string): Promise<Skill | undefined>;
  findByName(workspaceId: string, name: string): Promise<Skill | undefined>;
  /** Insert the skill AND its version-1 snapshot. */
  insert(values: NewSkill): Promise<Skill>;
  /** Apply the patch; writes a skill_versions snapshot when `patch.version` is set. */
  update(workspaceId: string, id: string, patch: SkillPatch): Promise<Skill | undefined>;
  /** Delete (links and versions cascade). False when no such skill. */
  delete(workspaceId: string, id: string): Promise<boolean>;
  /** Body snapshots, newest first. */
  listVersions(skillId: string): Promise<SkillVersionSummary[]>;
  getVersion(skillId: string, version: number): Promise<SkillVersion | undefined>;
  enabledBlocksForAgent(agentId: string): Promise<AgentSkillBlock[]>;
}

export interface ArchiveEntries {
  /** Markdown entries decoded as UTF-8 (path inside the archive). */
  markdown: { path: string; text: string }[];
  /** Every other file: listed only, never read or executed. */
  ignored: string[];
}

export interface ArchiveReader {
  /** Throws on a corrupt archive or when a size/entry limit is exceeded. */
  readMarkdownEntries(bytes: Uint8Array): ArchiveEntries;
}
