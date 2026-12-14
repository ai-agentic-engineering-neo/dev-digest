import { GitHubReadError, GitHubWriteError } from '../../platform/errors.js';

const NETWORK_CODES = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'];

/** Octokit, timeout and network failures → the domain's read error. */
export function toReadError(err: unknown): GitHubReadError {
  const e = err as { status?: number; code?: string; name?: string; message?: string };
  const message = e?.message ?? String(err);
  if (e?.status === 404) return new GitHubReadError('not_found', message);
  const rateLimited = e?.status === 403 && /rate limit/i.test(message);
  const transient =
    e?.name === 'TimeoutError' ||
    NETWORK_CODES.includes(e?.code ?? '') ||
    e?.status === 429 ||
    (e?.status ?? 0) >= 500 ||
    rateLimited;
  return new GitHubReadError(transient ? 'transient' : 'permanent', message);
}

/** Octokit failures of a commit / PR write → the domain's write error. */
export function toWriteError(err: unknown): GitHubWriteError {
  if (err instanceof GitHubWriteError) return err;
  const e = err as { status?: number; code?: string; name?: string; message?: string };
  const message = e?.message ?? String(err);
  if (/workflow/i.test(message) && /scope|permission|refusing/i.test(message)) {
    return new GitHubWriteError('workflow_scope', message, e?.status);
  }
  if (e?.status === 401 || e?.status === 403 || e?.status === 404) {
    return new GitHubWriteError('no_access', message, e?.status);
  }
  const transient =
    e?.name === 'TimeoutError' ||
    NETWORK_CODES.includes(e?.code ?? '') ||
    e?.status === 429 ||
    (e?.status ?? 0) >= 500;
  return new GitHubWriteError(transient ? 'transient' : 'permanent', message, e?.status);
}
