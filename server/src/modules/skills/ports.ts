import type { TxHandle } from '../../platform/unit-of-work.js';
import type {
  NewSkill,
  SkillAgentUseRecord,
  SkillChanges,
  SkillRecord,
  SkillRunUsage,
  SkillVersionRecord,
} from './types.js';

/**
 * Persistence port for the skills use cases. `SkillsRepository` (Drizzle)
 * implements it; hermetic service tests pass an in-memory fake.
 */
export interface SkillsStore {
  list(workspaceId: string): Promise<SkillRecord[]>;
  findById(workspaceId: string, id: string, tx?: TxHandle): Promise<SkillRecord | undefined>;
  insert(skill: NewSkill, tx?: TxHandle): Promise<SkillRecord>;
  update(workspaceId: string, id: string, changes: SkillChanges, tx?: TxHandle): Promise<SkillRecord | undefined>;
  deleteById(workspaceId: string, id: string): Promise<boolean>;
  /** Idempotent per (skill, version). */
  snapshotVersion(skillId: string, version: number, body: string, tx?: TxHandle): Promise<void>;
  listVersions(skillId: string): Promise<SkillVersionRecord[]>;
  /** Agents linking the skill (read-only view of `agent_skills`). */
  agentUses(skillId: string): Promise<SkillAgentUseRecord[]>;
  /** Runs whose trace lists the skill (by id; by name for traces older than skill_ids). */
  runUsage(workspaceId: string, skill: Pick<SkillRecord, 'id' | 'name'>, limit: number): Promise<SkillRunUsage>;
}
