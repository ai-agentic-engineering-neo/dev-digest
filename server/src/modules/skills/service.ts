import type {
  CreateSkillInput,
  Skill,
  SkillImportPreview,
  SkillImportRequest,
  SkillSummary,
  UpdateSkillInput,
} from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { resolveInitialEnabled } from './helpers.js';
import { parseSkillImport } from './import-parser.js';
import type { SkillStore } from './ports.js';

export interface SkillsServiceDeps {
  store: SkillStore;
}

/**
 * Skills: reusable, text-only review instructions that agents link to.
 * The database is the source of truth; nothing in a skill is ever executed.
 */
export class SkillsService {
  constructor(private deps: SkillsServiceDeps) {}

  async listSkills(workspaceId: string): Promise<SkillSummary[]> {
    return this.deps.store.listSkillSummaries(workspaceId);
  }

  async getSkill(workspaceId: string, skillId: string): Promise<Skill> {
    const skill = await this.deps.store.getSkill(workspaceId, skillId);

    if (!skill) {
      throw new NotFoundError('Skill not found');
    }

    return skill;
  }

  async createSkill(workspaceId: string, input: CreateSkillInput): Promise<Skill> {
    return this.deps.store.insertSkill({
      workspaceId,
      name: input.name,
      description: input.description,
      type: input.type,
      body: input.body,
      source: input.source ?? 'manual',
      enabled: resolveInitialEnabled(input),
    });
  }

  async updateSkill(workspaceId: string, skillId: string, patch: UpdateSkillInput): Promise<Skill> {
    const skill = await this.deps.store.updateSkill(workspaceId, skillId, patch);

    if (!skill) {
      throw new NotFoundError('Skill not found');
    }

    return skill;
  }

  async deleteSkill(workspaceId: string, skillId: string): Promise<void> {
    const isDeleted = await this.deps.store.deleteSkill(workspaceId, skillId);

    if (!isDeleted) {
      throw new NotFoundError('Skill not found');
    }
  }

  /** Read an uploaded .md or .zip and return what would be saved. Saves nothing. */
  previewImport(request: SkillImportRequest): SkillImportPreview {
    return parseSkillImport(request);
  }
}
