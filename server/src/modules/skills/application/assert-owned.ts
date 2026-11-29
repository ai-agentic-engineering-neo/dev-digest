import { skillNotFound } from '../domain/errors.js';
import type { SkillRepository } from './ports.js';

/** Rejects ids that are unknown or belong to another workspace. */
export class AssertSkillsOwned {
  constructor(private readonly deps: { skills: SkillRepository }) {}

  async execute({ workspaceId, skillIds }: { workspaceId: string; skillIds: string[] }): Promise<void> {
    if (skillIds.length === 0) return;
    // Postgres returns uuids in lower case; accept any case from the caller.
    const owned = new Set(await this.deps.skills.existingIds(workspaceId, skillIds));
    const missing = skillIds.filter((id) => !owned.has(id.toLowerCase()));
    if (missing.length > 0) throw skillNotFound('Skill not found', { skill_ids: missing });
  }
}
