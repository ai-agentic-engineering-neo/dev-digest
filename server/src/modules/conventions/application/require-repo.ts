import { NotFoundError } from '../../../kernel/errors.js';
import type { RepoCheckout, RepoLookup } from './ports.js';

/** The repo of this workspace, or `not_found`. */
export async function requireRepo(
  repos: RepoLookup,
  workspaceId: string,
  repoId: string,
): Promise<RepoCheckout> {
  const repo = await repos.getCheckout(workspaceId, repoId);
  if (!repo) throw new NotFoundError('Repository not found');
  return repo;
}
