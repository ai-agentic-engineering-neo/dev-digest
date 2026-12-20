// Covers the Octokit CiActions adapter (SPEC-06 AC-29, AC-32, AC-33):
// - runs are mapped and a fork run (empty pull_requests) keeps pr_number null
// - a 404 on the per-file route falls back to the repository runs filtered by workflow path
// - an artifact whose declared size is above the cap answers { tooLarge: true }
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';

const repo = { owner: 'acme', name: 'widgets' };

function clientWith(actions: Record<string, unknown>): OctokitGitHubClient {
  const c = new OctokitGitHubClient('token');
  (c as unknown as { octokit: unknown }).octokit = { rest: { actions } };
  return c;
}

const run = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  conclusion: 'success',
  html_url: `https://github.com/acme/widgets/actions/runs/${id}`,
  head_sha: 'abc',
  pull_requests: [],
  head_repository: { full_name: 'acme/widgets' },
  event: 'pull_request',
  run_started_at: '2026-12-19T10:00:00Z',
  created_at: '2026-12-19T09:59:00Z',
  ...extra,
});

describe('OctokitGitHubClient CiActions', () => {
  it('maps completed runs and keeps pr_number null for a fork run', async () => {
    const client = clientWith({
      listWorkflowRuns: async () => ({
        data: { workflow_runs: [run(1, { pull_requests: [{ number: 7 }] }), run(2)] },
      }),
    });
    const runs = await client.listCompletedWorkflowRuns(repo, 'devdigest-review.yml', 50);
    expect(runs.map((r) => [r.id, r.pr_number])).toEqual([
      [1, 7],
      [2, null],
    ]);
  });

  it('maps the head repository and the triggering event', async () => {
    const client = clientWith({
      listWorkflowRuns: async () => ({
        data: {
          workflow_runs: [run(1, { head_repository: { full_name: 'evil/widgets' }, event: 'workflow_run' })],
        },
      }),
    });
    const [r] = await client.listCompletedWorkflowRuns(repo, 'devdigest-review.yml', 50);
    expect(r).toMatchObject({ head_repo: 'evil/widgets', event: 'workflow_run' });
  });

  it('falls back to the repository runs filtered by workflow path on a 404', async () => {
    const client = clientWith({
      listWorkflowRuns: async () => {
        throw Object.assign(new Error('Not Found'), { status: 404 });
      },
      listWorkflowRunsForRepo: async () => ({
        data: {
          workflow_runs: [
            run(1, { path: '.github/workflows/devdigest-review.yml' }),
            run(2, { path: '.github/workflows/other.yml' }),
          ],
        },
      }),
    });
    const runs = await client.listCompletedWorkflowRuns(repo, 'devdigest-review.yml', 50);
    expect(runs.map((r) => r.id)).toEqual([1]);
  });

  it('answers tooLarge when the inflated file is above the cap, and the text when it fits', async () => {
    const zip = zipSync({ 'devdigest-result.json': strToU8('x'.repeat(200)) });
    const buf = zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength);
    const client = clientWith({ downloadArtifact: async () => ({ data: buf }) });
    expect(await client.downloadArtifactFile(repo, 9, 'devdigest-result.json', 100)).toEqual({ tooLarge: true });
    expect(await client.downloadArtifactFile(repo, 9, 'devdigest-result.json', 1000)).toEqual({
      text: 'x'.repeat(200),
    });
  });
});
