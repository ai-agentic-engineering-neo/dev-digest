/**
 * Blast infrastructure ring, no network: `GithubPriorPullsSource` over a fake GitHub factory.
 * It translates GitHub failures to error codes and never lets the original text out.
 *
 * Shapes assumed from the plan C (step 6): `new GithubPriorPullsSource(() => Promise<GitHubClient>)`,
 * `list({ owner, name }, ref, paths, perFile) -> FileHistory[]` (`merged_at` -> `mergedAt`).
 */
import { describe, it, expect, vi } from 'vitest';
import type { GitHubClient } from '@devdigest/shared';
import { AppError, ConfigError } from '../src/kernel/errors.js';
import { GithubPriorPullsSource } from '../src/modules/blast/infrastructure/github-prior-pulls.source.js';

const REPO = { owner: 'acme', name: 'blast' };

function fakeGithub(listPullsTouchingFiles: (...args: unknown[]) => unknown) {
  return { listPullsTouchingFiles: vi.fn(listPullsTouchingFiles) } as unknown as GitHubClient & {
    listPullsTouchingFiles: ReturnType<typeof vi.fn>;
  };
}

async function failure(source: GithubPriorPullsSource): Promise<AppError> {
  try {
    await source.list(REPO, 'main', ['src/a.ts'], 10);
  } catch (err) {
    return err as AppError;
  }
  throw new Error('expected list() to reject');
}

describe('GithubPriorPullsSource', () => {
  it('maps a missing token (ConfigError from the factory) to github_unavailable', async () => {
    const source = new GithubPriorPullsSource(async () => {
      throw new ConfigError('GITHUB_TOKEN is not configured');
    });

    const err = await failure(source);

    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('github_unavailable');
  });

  it('maps any other GitHub failure to external_service_error without its text or details', async () => {
    const github = fakeGithub(async () => {
      throw Object.assign(new Error('secret-ish'), { status: 403 });
    });
    const source = new GithubPriorPullsSource(async () => github);

    const err = await failure(source);

    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('external_service_error');
    expect(err.message).not.toContain('secret-ish');
    expect(err.details).toBeUndefined();
    expect(JSON.stringify(err)).not.toContain('secret-ish');
  });

  it('maps a plain object rejection (not an Error) the same way', async () => {
    const github = fakeGithub(async () => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw { status: 403, message: 'secret-ish' };
    });
    const source = new GithubPriorPullsSource(async () => github);

    const err = await failure(source);

    expect(err.code).toBe('external_service_error');
    expect(err.message).not.toContain('secret-ish');
  });

  it('passes the repo, ref, paths and perFile to the client once, and maps the answer to FileHistory', async () => {
    const github = fakeGithub(async () => [
      {
        path: 'src/a.ts',
        pulls: [
          { number: 3, title: 'Fix', author: 'alice', merged_at: '2026-03-01T00:00:00Z' },
          { number: 5, title: 'Draft', author: 'unknown', merged_at: null },
        ],
      },
    ]);
    const source = new GithubPriorPullsSource(async () => github);

    const result = await source.list(REPO, 'main', ['src/a.ts'], 10);

    expect(github.listPullsTouchingFiles).toHaveBeenCalledTimes(1);
    expect(github.listPullsTouchingFiles).toHaveBeenCalledWith(REPO, 'main', ['src/a.ts'], 10);
    expect(result).toEqual([
      {
        path: 'src/a.ts',
        pulls: [
          { number: 3, title: 'Fix', author: 'alice', mergedAt: '2026-03-01T00:00:00Z' },
          { number: 5, title: 'Draft', author: 'unknown', mergedAt: null },
        ],
      },
    ]);
  });
});
