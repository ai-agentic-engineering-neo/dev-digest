import type { GitHubClient } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import type { PullRepoRef, PullStore, SyncLogger } from './ports.js';
import { DIFF_STATS_BACKFILL_LIMIT } from './constants.js';

/**
 * PR sync use cases: import the PR list from GitHub into the local store.
 * Shared by `GET /repos/:id/pulls` (tolerant, local-first) and
 * `POST /repos/:id/poll` (explicit, errors surface). No review is ever triggered
 * here: reviews are manual.
 */
export class PullSyncService {
  private readonly pulls: PullStore;
  private readonly github: () => Promise<GitHubClient>;

  constructor(deps: { pulls: PullStore; github: () => Promise<GitHubClient> }) {
    this.pulls = deps.pulls;
    this.github = deps.github;
  }

  async findRepo(workspaceId: string, repoId: string): Promise<PullRepoRef> {
    const repo = await this.pulls.findRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }

  /**
   * Explicit refresh (`POST /repos/:id/poll`): sync the PR list and stamp
   * `last_polled_at`. A missing GitHub token or a GitHub error propagates.
   */
  async poll(workspaceId: string, repoId: string, now: Date): Promise<{ synced: number }> {
    const repo = await this.findRepo(workspaceId, repoId);
    const gh = await this.github();
    const pulls = await gh.listPullRequests({ owner: repo.owner, name: repo.name });
    await this.pulls.upsertFromGitHub(workspaceId, repo.id, pulls);
    await this.pulls.markPolled(repo.id, now);
    return { synced: pulls.length };
  }

  /**
   * Local-first refresh before listing PRs: sync from GitHub when a token is
   * configured, then backfill diff stats GitHub's list payload lacks. Never
   * throws for GitHub problems, so already-imported PRs stay viewable offline.
   */
  async refreshForList(workspaceId: string, repo: PullRepoRef, log: SyncLogger): Promise<void> {
    let gh: GitHubClient;
    try {
      gh = await this.github();
    } catch (err) {
      log.warn({ err }, 'GitHub client unavailable (no token / offline); serving persisted PRs');
      return;
    }

    try {
      const pulls = await gh.listPullRequests({ owner: repo.owner, name: repo.name });
      await this.pulls.upsertFromGitHub(workspaceId, repo.id, pulls);
    } catch (err) {
      log.warn({ err }, 'GitHub PR sync skipped (no token / offline); serving persisted PRs');
    }

    // Capped per request (each backfill is a detail fetch); the periodic
    // refetch chips away at any remainder.
    const missing = await this.pulls.listMissingDiffStats(repo.id, DIFF_STATS_BACKFILL_LIMIT);
    for (const pr of missing) {
      try {
        const detail = await gh.getPullRequest({ owner: repo.owner, name: repo.name }, pr.number);
        await this.pulls.updateDiffStats(pr.id, {
          additions: detail.additions,
          deletions: detail.deletions,
          filesCount: detail.files_count,
        });
      } catch (err) {
        log.warn({ err, number: pr.number }, 'PR diff-stat backfill skipped');
      }
    }
  }
}
