import type { BlastRadiusResponse, PriorPrsResponse } from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';
import {
  BLAST_LOG_SOURCE,
  EMPTY_INDEX_VIEW,
  PRIOR_PRS_MAX,
  PRIOR_PRS_MAX_FILES,
  PRIOR_PRS_PER_FILE,
} from './constants.js';
import { buildPrHistory, changedPaths, pickHistoryPaths, toBlastRadius } from './helpers.js';
import type { BlastIndexReader, PriorPrsSource, PrScopeReader } from './ports.js';
import type { BlastLimits, BlastLogger } from './types.js';

export interface BlastServiceDeps {
  prs: PrScopeReader;
  index: BlastIndexReader;
  github: () => Promise<PriorPrsSource>;
  limits: BlastLimits;
  log: BlastLogger;
}

/**
 * Blast radius + prior PRs. Never calls a model; blast reads only the repo-intel index.
 */
export class BlastService {
  constructor(private readonly deps: BlastServiceDeps) {}

  /** GET /pulls/:id/blast — one index read for the PR's persisted changed files. */
  async forPull(workspaceId: string, prId: string): Promise<BlastRadiusResponse> {
    const { detail, repo } = await this.deps.prs.persistedDetail(workspaceId, prId);
    const files = changedPaths(detail.files);
    const view = files.length === 0 ? EMPTY_INDEX_VIEW : await this.deps.index.getBlastRadius(repo.id, files);
    const out = toBlastRadius(view, this.deps.limits);
    this.deps.log.info(
      {
        prId,
        repoId: repo.id,
        files: files.length,
        source: BLAST_LOG_SOURCE,
        degraded: out.degraded,
        reason: out.reason,
        symbols: out.stats.symbols,
        callers: out.stats.callers,
      },
      'blast radius read from the repo-intel index (no parsing, no model)',
    );
    return out;
  }

  /** GET /pulls/:id/history — merged PRs that touched the same files (GitHub only). */
  async priorPrs(workspaceId: string, prId: string): Promise<PriorPrsResponse> {
    const { detail, repo } = await this.deps.prs.persistedDetail(workspaceId, prId);
    const paths = pickHistoryPaths(detail.files, PRIOR_PRS_MAX_FILES);
    if (paths.length === 0) return { history: [] };
    let gh: PriorPrsSource;
    try {
      gh = await this.deps.github();
    } catch {
      throw new AppError('github_unavailable', 'Connect a GitHub token to see prior PRs.', 400);
    }
    const touches = await gh.listMergedPullsTouching(
      { owner: repo.owner, name: repo.name },
      detail.base,
      paths,
      PRIOR_PRS_PER_FILE,
    );
    return buildPrHistory(touches, detail.number, PRIOR_PRS_MAX);
  }
}
