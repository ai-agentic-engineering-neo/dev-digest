import { NotFoundError } from '../../../kernel/errors.js';
import type { RepoLookup } from './ports.js';

/**
 * Both repo-intel use cases check ownership before touching a repo, because the
 * repo-intel facade and job payloads are keyed by repo id alone.
 */
export async function assertRepoOwned(
  repos: RepoLookup,
  workspaceId: string,
  repoId: string,
): Promise<void> {
  if (!(await repos.exists(workspaceId, repoId))) throw new NotFoundError('Repo not found');
}
