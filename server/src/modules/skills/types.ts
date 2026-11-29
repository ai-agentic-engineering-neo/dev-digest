import type { SkillSource, SkillType } from '@devdigest/shared';

/**
 * skills — domain types. The repository maps DB rows into these so no Drizzle
 * type leaves infrastructure (OA-D2). The API shapes (`Skill`, `SkillVersion`,
 * `SkillImportPreview`) are Zod contracts in @devdigest/shared.
 */

/** Domain view of one `skills` row. */
export interface SkillRecord {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
  version: number;
  evidenceFiles: string[] | null;
  createdAt: Date;
}

/** Fields a create writes. */
export interface NewSkill {
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  source: SkillSource;
  body: string;
  enabled: boolean;
  version: number;
}

/** Fields an update may change. */
export interface SkillChanges {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
  version?: number;
}

/** One `skill_versions` snapshot. */
export interface SkillVersionRecord {
  skillId: string;
  version: number;
  body: string;
  createdAt: Date;
}

/** An agent linking a skill (read from the agents module's link table). */
export interface SkillAgentUseRecord {
  agentId: string;
  agentName: string;
  agentEnabled: boolean;
  order: number;
}

/** A review run whose traced prompt included the skill. */
export interface SkillRunUseRecord {
  runId: string;
  ranAt: Date;
  agentName: string | null;
  prId: string | null;
  prNumber: number | null;
  repoId: string | null;
  status: string | null;
  findings: number | null;
  skillsTokens: number | null;
}

export interface SkillRunUsage {
  total: number;
  lastUsedAt: Date | null;
  recent: SkillRunUseRecord[];
}

/** Token counter port (container.tokenizer satisfies it). */
export interface SkillTokenCounter {
  count(text: string): number;
}

/** Logging port (Fastify's pino satisfies it). */
export interface SkillsLogger {
  warn: (obj: unknown, msg?: string) => void;
}
