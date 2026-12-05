import { describe, it, expect } from 'vitest';
import type { PullRef } from '@devdigest/shared';
import { PullsService } from '../src/modules/pulls/service.js';
import type { PullsRepository } from '../src/modules/pulls/ports.js';
import { NotFoundError } from '../src/platform/errors.js';

/** In-memory PullsRepository: repos are `${ws}:${repoId}` keys, PRs carry their workspace. */
class FakePullsRepository implements PullsRepository {
  constructor(
    private readonly repos: Set<string>,
    private readonly pulls: Array<PullRef & { workspaceId: string }>,
  ) {}
  async repoExists(workspaceId: string, repoId: string): Promise<boolean> {
    return this.repos.has(`${workspaceId}:${repoId}`);
  }
  async findByNumber(workspaceId: string, repoId: string, number: number): Promise<PullRef | null> {
    const hit = this.pulls.find(
      (p) => p.workspaceId === workspaceId && p.repo_id === repoId && p.number === number,
    );
    if (!hit) return null;
    const { workspaceId: _ws, ...pr } = hit;
    return pr;
  }
}

const PR: PullRef = {
  id: 'pr-1',
  repo_id: 'repo-1',
  number: 7,
  title: 'Add rate limiting',
  author: 'marisa',
  head_sha: 'deadbeef',
  status: 'open',
};

function service() {
  return new PullsService({
    repo: new FakePullsRepository(new Set(['ws-1:repo-1']), [{ ...PR, workspaceId: 'ws-1' }]),
  });
}

describe('PullsService.getByNumber', () => {
  it('throws NotFoundError("Repo not found") when the repo is not in the workspace', async () => {
    const err = await service().getByNumber('ws-2', 'repo-1', 7).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err).toMatchObject({ code: 'not_found', message: 'Repo not found', statusCode: 404 });
  });

  it('throws NotFoundError("Pull request not found") when the PR is not imported', async () => {
    const err = await service().getByNumber('ws-1', 'repo-1', 8).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err).toMatchObject({ code: 'not_found', message: 'Pull request not found' });
  });

  it('returns the repository PullRef unchanged', async () => {
    await expect(service().getByNumber('ws-1', 'repo-1', 7)).resolves.toEqual(PR);
  });
});
