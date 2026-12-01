import { noneAccepted } from '../domain/errors.js';
import type { ConventionRepository, RepoLookup, SkillCreator } from './ports.js';
import { requireRepo } from './require-repo.js';

export class CreateConventionSkill {
  constructor(
    private readonly deps: {
      repos: RepoLookup;
      conventions: ConventionRepository;
      skills: SkillCreator;
    },
  ) {}

  async execute(cmd: {
    workspaceId: string;
    repoId: string;
    name: string;
    description: string;
    body: string;
    enabled?: boolean;
  }): Promise<{ id: string; name: string }> {
    const { workspaceId, repoId, name, description, body } = cmd;
    await requireRepo(this.deps.repos, workspaceId, repoId);
    const items = await this.deps.conventions.list(workspaceId, repoId);
    if (!items.some((c) => c.status === 'accepted')) throw noneAccepted();
    return this.deps.skills.createExtracted({
      workspaceId,
      name,
      description,
      body,
      type: 'convention',
      source: 'extracted',
      enabled: cmd.enabled ?? false,
    });
  }
}
