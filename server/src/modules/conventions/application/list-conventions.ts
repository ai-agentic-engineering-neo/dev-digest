import type { Convention, ConventionScan } from '../domain/convention.js';
import type { ConventionRepository, RepoLookup } from './ports.js';
import { requireRepo } from './require-repo.js';

export interface ConventionListing {
  items: Convention[];
  scan: ConventionScan | null;
}

export class ListConventions {
  constructor(private readonly deps: { repos: RepoLookup; conventions: ConventionRepository }) {}

  async execute(query: { workspaceId: string; repoId: string }): Promise<ConventionListing> {
    const { workspaceId, repoId } = query;
    await requireRepo(this.deps.repos, workspaceId, repoId);
    const [items, scan] = await Promise.all([
      this.deps.conventions.list(workspaceId, repoId),
      this.deps.conventions.findScan(workspaceId, repoId),
    ]);
    return { items, scan };
  }
}
