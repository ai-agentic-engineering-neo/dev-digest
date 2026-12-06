import type { GitHubClient } from '@devdigest/shared';
import { AppError, ConfigError, ExternalServiceError } from '../../../kernel/errors.js';
import type { PriorPullsSource } from '../application/ports.js';
import type { FileHistory } from '../domain/prior-pulls.js';

/**
 * Reads PR history through the GitHub port. `github` rejects with `ConfigError` when there is no
 * token. The original error text is dropped: it may carry request details.
 */
export class GithubPriorPullsSource implements PriorPullsSource {
  constructor(private readonly github: () => Promise<GitHubClient>) {}

  async list(
    repo: { owner: string; name: string },
    ref: string,
    paths: string[],
    perFile: number,
  ): Promise<FileHistory[]> {
    let client: GitHubClient;
    try {
      client = await this.github();
    } catch (err) {
      if (err instanceof ConfigError) {
        throw new AppError('github_unavailable', 'Connect a GitHub token to read prior PRs.');
      }
      throw new ExternalServiceError('GitHub PR history is unavailable');
    }
    try {
      const rows = await client.listPullsTouchingFiles(repo, ref, paths, perFile);
      return rows.map((r) => ({
        path: r.path,
        pulls: r.pulls.map((p) => ({ number: p.number, title: p.title, author: p.author, mergedAt: p.merged_at })),
      }));
    } catch {
      throw new ExternalServiceError('GitHub PR history is unavailable');
    }
  }
}
