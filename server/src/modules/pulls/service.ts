import type {
  GitHubClient,
  PrCommentInput,
  PrDetail,
  PrMeta,
  PrReviewComment,
  RepoRef,
} from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { UnitOfWork } from '../../platform/unit-of-work.js';
import type { PullsStore } from './ports.js';
import type { PullRecord, PullsLogger, RepoCoords } from './types.js';
import { needsDiffStats, toPersistedPrDetail, toPrMeta, totalCostByPr } from './helpers.js';
import { DIFF_STAT_BACKFILL_LIMIT } from './constants.js';

/** Collaborators, injected by the composition root / routes (OA-A2). */
export interface PullsServiceDeps {
  repo: PullsStore;
  /** GitHub port. Throws when no token is configured (local-first: callers degrade). */
  github: () => Promise<GitHubClient>;
  uow: UnitOfWork;
  log: PullsLogger;
  /** Clock, injectable for tests. */
  now?: () => number;
}

/**
 * pulls — application service (reference module for the onion layout).
 * Use cases for importing and reading PRs. Local-first: GitHub refreshes data
 * when a token is configured, but reads never fail because GitHub is offline.
 * Reviews are triggered elsewhere (manual, owned by `reviews`).
 */
export class PullsService {
  private readonly now: () => number;

  constructor(private readonly deps: PullsServiceDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** GET /repos/:id/pulls — sync (best effort), backfill diff stats, roll up score + cost. */
  async listForRepo(workspaceId: string, repoId: string): Promise<PrMeta[]> {
    const { repo: store, log } = this.deps;
    const repo = await this.requireRepo(workspaceId, repoId);
    const gh = await this.tryGitHub('GitHub client unavailable (no token / offline); serving persisted PRs');

    if (gh) {
      try {
        const pulls = await gh.listPullRequests({ owner: repo.owner, name: repo.name });
        await store.upsertFromGitHub(workspaceId, repo.id, pulls);
      } catch (err) {
        log.warn({ err }, 'GitHub PR sync skipped (no token / offline); serving persisted PRs');
      }
    }

    const pulls = await store.listByRepo(repo.id);
    if (gh) await this.backfillDiffStats(gh, repo, pulls);

    const prIds = pulls.map((p) => p.id);
    const [scores, runs] = await Promise.all([
      store.latestReviewScores(prIds),
      store.runCosts(prIds),
    ]);
    const costByPr = totalCostByPr(runs);
    const now = this.now();
    return pulls.map((pr) =>
      toPrMeta(pr, { score: scores.get(pr.id) ?? null, costUsd: costByPr.get(pr.id) ?? null, now }),
    );
  }

  /** POST /repos/:id/poll — sync the PR list only (never triggers a review). */
  async syncFromGitHub(workspaceId: string, repoId: string): Promise<{ synced: number }> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const gh = await this.deps.github(); // no token → ConfigError, surfaced to the caller
    const pulls = await gh.listPullRequests({ owner: repo.owner, name: repo.name });
    // Network first, then one short transaction for the writes.
    const synced = await this.deps.uow.run(async (tx) => {
      const n = await this.deps.repo.upsertFromGitHub(workspaceId, repo.id, pulls, tx);
      await this.deps.repo.touchRepoPolled(repo.id, new Date(this.now()), tx);
      return n;
    });
    return { synced };
  }

  /** GET /pulls/:id — fresh detail from GitHub, else the persisted copy. */
  async detail(workspaceId: string, prId: string): Promise<PrDetail> {
    const { pr, repo } = await this.requirePrAndRepo(workspaceId, prId);
    try {
      const gh = await this.deps.github();
      const detail = await gh.getPullRequest({ owner: repo.owner, name: repo.name }, pr.number);
      await this.deps.uow.run((tx) => this.deps.repo.replaceDetail(pr.id, detail, tx));
      return { ...detail, id: pr.id };
    } catch (err) {
      this.deps.log.warn(
        { err },
        'GitHub PR detail refresh skipped (no token / offline); serving persisted detail',
      );
      const [files, commits] = await Promise.all([
        this.deps.repo.listFiles(pr.id),
        this.deps.repo.listCommits(pr.id),
      ]);
      return toPersistedPrDetail(pr, files, commits);
    }
  }

  /** Persisted PR snapshot for other modules (intent); never calls GitHub. */
  async persistedDetail(
    workspaceId: string,
    prId: string,
  ): Promise<{ detail: PrDetail; repo: RepoRef & { id: string } }> {
    const { pr, repo } = await this.requirePrAndRepo(workspaceId, prId);
    const [files, commits] = await Promise.all([
      this.deps.repo.listFiles(pr.id),
      this.deps.repo.listCommits(pr.id),
    ]);
    return {
      detail: toPersistedPrDetail(pr, files, commits),
      repo: { id: repo.id, owner: repo.owner, name: repo.name },
    };
  }

  /** GET /pulls/:id/comments — proxied live to GitHub; [] when unavailable. */
  async listComments(workspaceId: string, prId: string): Promise<PrReviewComment[]> {
    const { pr, repo } = await this.requirePrAndRepo(workspaceId, prId);
    const gh = await this.tryGitHub('GitHub client unavailable; serving no PR comments');
    if (!gh) return [];
    try {
      return await gh.listReviewComments({ owner: repo.owner, name: repo.name }, pr.number);
    } catch (err) {
      this.deps.log.warn({ err }, 'GitHub review-comments fetch skipped (offline / error)');
      return [];
    }
  }

  /** POST /pulls/:id/comments — create an inline comment on GitHub immediately. */
  async createComment(
    workspaceId: string,
    prId: string,
    input: PrCommentInput,
  ): Promise<PrReviewComment> {
    const { pr, repo } = await this.requirePrAndRepo(workspaceId, prId);
    let gh: GitHubClient;
    try {
      gh = await this.deps.github();
    } catch {
      throw new AppError('github_unavailable', 'Connect a GitHub token to post comments.', 400);
    }
    try {
      return await gh.createReviewComment({ owner: repo.owner, name: repo.name }, pr.number, {
        commitId: pr.headSha,
        path: input.path,
        line: input.line,
        ...(input.side ? { side: input.side } : {}),
        body: input.body,
        ...(input.in_reply_to != null ? { inReplyTo: input.in_reply_to } : {}),
      });
    } catch (err) {
      // GitHub rejects comments on lines outside the diff / on closed PRs (422).
      const msg = err instanceof Error ? err.message : 'Failed to post the comment to GitHub.';
      throw new AppError('github_comment_failed', msg, 400, { cause: String(err) });
    }
  }

  /**
   * Repo coordinates for other modules (conventions); never calls GitHub;
   * NotFoundError outside the workspace.
   */
  async repoCoords(workspaceId: string, repoId: string): Promise<RepoCoords> {
    return this.requireRepo(workspaceId, repoId);
  }

  // ---- internals -------------------------------------------------------------

  private async requireRepo(workspaceId: string, repoId: string): Promise<RepoCoords> {
    const repo = await this.deps.repo.findRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }

  private async requirePrAndRepo(
    workspaceId: string,
    prId: string,
  ): Promise<{ pr: PullRecord; repo: RepoCoords }> {
    const pr = await this.deps.repo.findPull(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    const repo = await this.deps.repo.findRepoById(pr.repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return { pr, repo };
  }

  private async tryGitHub(warning: string): Promise<GitHubClient | null> {
    try {
      return await this.deps.github();
    } catch (err) {
      this.deps.log.warn({ err }, warning);
      return null;
    }
  }

  /** Fill zeroed diff stats from the detail endpoint (capped; per-PR failures skipped). */
  private async backfillDiffStats(gh: GitHubClient, repo: RepoCoords, pulls: PullRecord[]) {
    const pending = pulls.filter(needsDiffStats).slice(0, DIFF_STAT_BACKFILL_LIMIT);
    for (const pr of pending) {
      try {
        const detail = await gh.getPullRequest({ owner: repo.owner, name: repo.name }, pr.number);
        const stats = {
          additions: detail.additions,
          deletions: detail.deletions,
          filesCount: detail.files_count,
        };
        await this.deps.repo.updateDiffStats(pr.id, stats);
        Object.assign(pr, stats);
      } catch (err) {
        this.deps.log.warn({ err, number: pr.number }, 'PR diff-stat backfill skipped');
      }
    }
  }
}
