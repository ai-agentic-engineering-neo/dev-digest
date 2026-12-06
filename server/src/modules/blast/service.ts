import type { BlastRadius, PriorPrsResponse } from '@devdigest/shared';
import { AppError, ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import { MAX_CALLERS_PER_SYMBOL } from '../repo-intel/index.js';
import { emptyBlast, mapBlastResult } from './domain.js';
import { PRIOR_LIMIT } from './constants.js';
import type { BlastIntel, BlastPulls, BlastRepos, PriorPrSource } from './ports.js';

export interface BlastServiceDeps {
  pulls: BlastPulls;
  intel: BlastIntel;
  repos: BlastRepos;
  /** Resolver: the GitHub token can change, and may be missing (409). */
  github: () => Promise<PriorPrSource>;
}

/** Blast radius use case. `forPull` reads ports only (no LLM, GitHub or git); `priorFor` alone calls GitHub. */
export class BlastService {
  constructor(private deps: BlastServiceDeps) {}

  /** The PR's blast map: one facade call over its stored files. */
  async forPull(workspaceId: string, prId: string): Promise<BlastRadius> {
    const pr = await this.deps.pulls.getById(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    const { files } = await this.deps.pulls.filesAndCommits(pr.id);
    if (files.length === 0) return emptyBlast('no_data');
    const result = await this.deps.intel.getBlastRadius(
      pr.repoId,
      files.map((f) => f.path),
    );
    return mapBlastResult(result, MAX_CALLERS_PER_SYMBOL);
  }

  /** Up to `PRIOR_LIMIT` earlier PRs that touched the PR's stored files. */
  async priorFor(workspaceId: string, prId: string): Promise<PriorPrsResponse> {
    const pr = await this.deps.pulls.getById(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    const { files } = await this.deps.pulls.filesAndCommits(pr.id);
    if (files.length === 0) return { items: [] };
    const repo = await this.deps.repos.getById(workspaceId, pr.repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    const github = await this.deps.github();
    try {
      const items = await github.listPullsTouchingFiles(
        { owner: repo.owner, name: repo.name },
        files.map((f) => f.path),
        { excludeNumber: pr.number, limit: PRIOR_LIMIT },
      );
      return { items };
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new ExternalServiceError('GitHub lookup of prior PRs failed');
    }
  }
}
