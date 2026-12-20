import type { Skill, SkillSummary } from '@devdigest/shared';
import type { NewSkill, SkillPatch } from './types.js';

/** Storage for a workspace's skills. Every method is scoped by workspace. */
export interface SkillStore {
  /** All skills with the number of agents each is linked to, by name. */
  listSkillSummaries(workspaceId: string): Promise<SkillSummary[]>;

  getSkill(workspaceId: string, skillId: string): Promise<Skill | undefined>;

  insertSkill(values: NewSkill): Promise<Skill>;

  /**
   * Apply the patch. When the body changes, the old body and version are saved
   * to the version history and the version goes up, all in one transaction.
   */
  updateSkill(workspaceId: string, skillId: string, patch: SkillPatch): Promise<Skill | undefined>;

  /** Delete the skill; its agent links and versions go with it. False when it didn't exist. */
  deleteSkill(workspaceId: string, skillId: string): Promise<boolean>;
}
