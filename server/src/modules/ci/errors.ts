import { AppError, ConfigError, GitHubWriteError } from '../../platform/errors.js';

/** App errors of the CI export module. Status mapping stays in `app.ts`. */
export class CiError extends AppError {}

export const agentDisabled = () =>
  new CiError('agent_disabled', 'The agent is disabled; enable it before adding it to CI.', 409);

export const unsupportedProvider = () =>
  new CiError(
    'unsupported_provider',
    "Only agents on the 'openrouter' provider can run in CI.",
    409,
  );

export const repoHasOtherAgent = (repo: string) =>
  new CiError(
    'repo_has_other_agent',
    `${repo} already has another agent installed in CI. Only one agent per repository is supported.`,
    409,
  );

export const noInstallations = () =>
  new CiError('no_installations', 'This agent is not installed in any repository yet.', 409);

export const runnerBundleMissing = (location: string) =>
  new CiError(
    'runner_bundle_missing',
    `Runner bundle not found at ${location}. Build it: cd agent-runner && pnpm install && pnpm build (or set DEVDIGEST_RUNNER_BUNDLE).`,
    503,
  );

export const githubTokenMissing = () =>
  new CiError(
    'github_token_missing',
    'No GitHub token configured; add one in Settings → API Keys.',
    400,
  );

const MAX_MESSAGE = 200;

/** GitHub's own status and message, so a 404 or an SSO 403 is not reported as a missing permission. */
const githubSaid = (err: GitHubWriteError) =>
  ` GitHub said: ${err.status ?? 'no status'} ${err.message.slice(0, MAX_MESSAGE)}`;

/** Any failure of a GitHub call → a CI app error whose message never carries a token. */
export function toCiGithubError(err: unknown, repo: string): AppError {
  if (err instanceof CiError) return err;
  if (err instanceof ConfigError) return githubTokenMissing();
  if (err instanceof GitHubWriteError) {
    if (err.kind === 'workflow_scope') {
      return new CiError(
        'github_workflow_scope',
        `The GitHub token cannot write workflow files. Classic token: add the 'workflow' scope. Fine-grained token: 'Workflows: write'.${githubSaid(err)}`,
        403,
      );
    }
    if (err.kind === 'no_access') {
      return new CiError(
        'github_no_write_access',
        `The GitHub token has no write access to ${repo}. It needs 'Contents: write' and 'Pull requests: write'.${githubSaid(err)}`,
        403,
      );
    }
  }
  const raw = err instanceof Error ? err.message : String(err);
  return new CiError('github_error', `GitHub request failed: ${raw.slice(0, MAX_MESSAGE)}`, 502);
}

/** Message safe to show per repository in update / refresh results. */
export function errorMessage(err: unknown, repo: string): string {
  if (err instanceof AppError && !(err instanceof CiError)) {
    return toCiGithubError(err, repo).message;
  }
  if (err instanceof AppError) return err.message;
  const raw = err instanceof Error ? err.message : String(err);
  return raw.slice(0, MAX_MESSAGE);
}
