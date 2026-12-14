import { describe, it, expect } from 'vitest';
import { GitHubWriteError } from '../../platform/errors.js';
import { toCiGithubError } from './errors.js';

describe('toCiGithubError', () => {
  it('appends the status and message GitHub returned to a no-access error', () => {
    const err = toCiGithubError(new GitHubWriteError('no_access', 'Not Found', 404), 'a/b');
    // The user sees why GitHub refused, not only the generic permission hint.
    expect(err.message).toContain('GitHub said: 404 Not Found');
    expect(err.code).toBe('github_no_write_access');
  });

  it('names the missing status when GitHub sent none', () => {
    const err = toCiGithubError(new GitHubWriteError('no_access', 'boom'), 'a/b');
    // An error without an HTTP status still renders a readable message.
    expect(err.message).toContain('GitHub said: no status boom');
  });

  it('truncates a long GitHub message', () => {
    const err = toCiGithubError(new GitHubWriteError('no_access', 'x'.repeat(500), 403), 'a/b');
    // The message is capped at 200 characters of GitHub text.
    expect(err.message).not.toContain('x'.repeat(201));
  });
});
