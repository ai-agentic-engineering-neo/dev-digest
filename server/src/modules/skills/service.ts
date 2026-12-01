import type { Container } from '../../platform/container.js';
import type { Skill, SkillVersion } from '@devdigest/shared';
import { SkillsRepository, type InsertSkill, type UpdateSkill } from './repository.js';
import { toSkillDto, toSkillVersionDto } from './helpers.js';

/** Skills service. A skill is configuration text only — nothing here executes it. */
export class SkillsService {
  private repo: SkillsRepository;

  constructor(container: Container) {
    this.repo = new SkillsRepository(container.db);
  }

  async list(workspaceId: string): Promise<Skill[]> {
    return (await this.repo.list(workspaceId)).map(toSkillDto);
  }

  async get(workspaceId: string, id: string): Promise<Skill | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    return row ? toSkillDto(row) : undefined;
  }

  /** Version history, newest first; undefined when the skill isn't in this workspace. */
  async listVersions(workspaceId: string, id: string): Promise<SkillVersion[] | undefined> {
    if (!(await this.repo.getById(workspaceId, id))) return undefined;
    return (await this.repo.listVersions(id)).map(toSkillVersionDto);
  }

  async create(workspaceId: string, input: Omit<InsertSkill, 'workspaceId'>): Promise<Skill> {
    return toSkillDto(await this.repo.insert({ ...input, workspaceId }));
  }

  async update(workspaceId: string, id: string, patch: UpdateSkill): Promise<Skill | undefined> {
    const row = await this.repo.update(workspaceId, id, patch);
    return row ? toSkillDto(row) : undefined;
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    return this.repo.deleteById(workspaceId, id);
  }
}
