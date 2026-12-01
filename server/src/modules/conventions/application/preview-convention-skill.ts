import { buildSkillDraft, type SkillDraft } from '../domain/skill-draft.js';
import type { ConventionRepository, RepoLookup } from './ports.js';
import { requireRepo } from './require-repo.js';

export class PreviewConventionSkill {
  constructor(private readonly deps: { repos: RepoLookup; conventions: ConventionRepository }) {}

  async execute(query: { workspaceId: string; repoId: string }): Promise<SkillDraft> {
    const { workspaceId, repoId } = query;
    const repo = await requireRepo(this.deps.repos, workspaceId, repoId);
    const items = await this.deps.conventions.list(workspaceId, repoId);
    return buildSkillDraft(items, repo.fullName);
  }
}
