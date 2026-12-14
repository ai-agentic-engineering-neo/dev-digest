import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { WorkflowRunMeta } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitHubClient, MockRunnerBundleSource } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const TOKEN_LIKE = 'ghp_SECRETSECRETSECRET';
const SEEDED_REPO = 'acme/payments-api';

d('CI runs ingest (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let github: MockGitHubClient;
  const db = () => pg.handle.db;
  let nextRunId = 9_000_000;

  beforeAll(async () => {
    pg = await startPg();
    await seed(db());
    const [ws] = await db().select().from(t.workspaces);
    workspaceId = ws!.id;
    github = new MockGitHubClient();
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: {
        secrets: { get: async () => TOKEN_LIKE } as never,
        github,
        githubActions: github,
        runnerBundle: new MockRunnerBundleSource('// bundle\n'),
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  /** An installed agent on its own repo (or the seeded repo, which has PR #482). */
  async function setup(opts: { repo?: string; ciFailOn?: string } = {}) {
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: {
          name: `Ingest ${randomUUID().slice(0, 6)}`,
          provider: 'openrouter',
          model: 'deepseek/deepseek-v4-flash',
          system_prompt: 'p',
          ...(opts.ciFailOn ? { ci_fail_on: opts.ciFailOn } : {}),
        },
      })
    ).json() as { id: string; name: string };
    let repo = opts.repo;
    if (!repo) {
      const [user] = await db().select().from(t.users);
      const name = `repo-${randomUUID().slice(0, 8)}`;
      await db().insert(t.repos).values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, createdBy: user!.id });
      repo = `acme/${name}`;
    }
    const res = await app.inject({
      method: 'POST',
      url: `/agents/${agent.id}/export-ci`,
      payload: { repo, triggers: ['opened'], action: 'files' },
    });
    expect(res.statusCode).toBe(200);
    return { agent, repo };
  }

  function run(over: Partial<WorkflowRunMeta> = {}, createdAt = '2026-12-01T10:00:00Z'): WorkflowRunMeta {
    const id = nextRunId++;
    return {
      id,
      status: 'completed',
      conclusion: 'success',
      html_url: `https://github.com/acme/x/actions/runs/${id}`,
      created_at: createdAt,
      run_started_at: createdAt,
      pr_number: 7,
      ...over,
    };
  }
  const artifact = (agent: string, over: object = {}) => ({
    status: 'ok' as const,
    content: JSON.stringify({ findings_count: 3, critical: 2, warning: 1, suggestion: 0, cost_usd: 0.25, duration_ms: 4200, agent, ...over }),
  });
  const refresh = () => app.inject({ method: 'POST', url: '/ci/runs/refresh' });
  const ciRunsOf = async (repo: string) => {
    const rows = await db().select().from(t.ciInstallations).where(eq(t.ciInstallations.repo, repo));
    return db().select().from(t.ciRuns).where(eq(t.ciRuns.ciInstallationId, rows[0]!.id));
  };

  it('keeps a running run out of agent_runs, then completes the same row with an agent run', async () => {
    const { agent, repo } = await setup({ repo: SEEDED_REPO });
    const r = run({ status: 'in_progress', conclusion: null, pr_number: 482 });
    github.workflowRuns[repo] = [r];
    const first = await refresh();
    // REQ-45 / REQ-69: stored as running, no agent run yet.
    expect(first.json()).toMatchObject({ ingested: expect.any(Number), errors: [] });
    const [running] = await ciRunsOf(repo);
    expect(running!.status).toBe('running');
    expect(running!.agentRunId).toBeNull();
    expect(await db().select().from(t.agentRuns).where(eq(t.agentRuns.agentId, agent.id))).toHaveLength(0);

    github.workflowRuns[repo] = [{ ...r, status: 'completed', conclusion: 'success' }];
    github.artifacts[r.id] = artifact(agent.name, { pr_number: 482 });
    const second = await refresh();
    // REQ-53: the running row is updated, not duplicated.
    expect(second.json().updated).toBe(1);
    const rows = await ciRunsOf(repo);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: running!.id, status: 'succeeded', findingsCount: 3, costUsd: 0.25, durationMs: 4200, critical: 2 });
    const [agentRun] = await db().select().from(t.agentRuns).where(eq(t.agentRuns.agentId, agent.id));
    // REQ-52: source ci, the imported PR is linked, blockers follow ci_fail_on (critical → 2).
    expect(agentRun).toMatchObject({ source: 'ci', status: 'done', findingsCount: 3, blockers: 2, costUsd: 0.25 });
    expect(agentRun!.prId).not.toBeNull();
    expect(rows[0]!.agentRunId).toBe(agentRun!.id);
  });

  it('does not store skipped or cancelled runs and creates no duplicates on repeated refresh', async () => {
    const { agent, repo } = await setup();
    const ok = run();
    github.workflowRuns[repo] = [run({ conclusion: 'skipped' }), run({ conclusion: 'cancelled' }), ok];
    github.artifacts[ok.id] = artifact(agent.name, { findings_count: 0, critical: 0, warning: 0 });
    await refresh();
    const again = await refresh();
    const rows = await ciRunsOf(repo);
    // REQ-51 / REQ-46: only the real run, stored once.
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('no_findings');
    expect(again.json()).toMatchObject({ ingested: 0, updated: 0 });
    expect(await db().select().from(t.agentRuns).where(eq(t.agentRuns.agentId, agent.id))).toHaveLength(1);
  });

  it('records invalid artifacts as failed with a reason and no numbers', async () => {
    const { agent, repo } = await setup();
    const missing = run();
    const big = run();
    const wrong = run();
    const malformed = run();
    github.workflowRuns[repo] = [missing, big, wrong, malformed];
    github.artifacts[big.id] = { status: 'too_large' };
    github.artifacts[wrong.id] = artifact('Some Other Agent');
    github.artifacts[malformed.id] = { status: 'ok', content: '{not json' };
    await refresh();
    const rows = await ciRunsOf(repo);
    // REQ-48 / REQ-49: failed, reason set, nothing taken from the artifact.
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toMatchObject({ status: 'failed', findingsCount: null, costUsd: null, durationMs: null });
      expect(row.error).toBeTruthy();
    }
    const runs = await db().select().from(t.agentRuns).where(eq(t.agentRuns.agentId, agent.id));
    expect(runs.every((r) => r.status === 'failed')).toBe(true);
  });

  it('ingests other repositories when one fails and reports the failure', async () => {
    const a = await setup();
    const b = await setup();
    const rb = run();
    github.workflowRuns[b.repo] = [rb];
    github.artifacts[rb.id] = artifact(b.agent.name);
    github.failRepos.add(a.repo);
    try {
      const res = await refresh();
      // REQ-54.
      expect(res.statusCode).toBe(200);
      expect(res.json().errors).toEqual([{ repo: a.repo, error: expect.any(String) }]);
      expect(await ciRunsOf(b.repo)).toHaveLength(1);
      expect(res.body).not.toContain(TOKEN_LIKE);
    } finally {
      github.failRepos.delete(a.repo);
    }
  });

  it('answers 400 github_token_missing on refresh without a token', async () => {
    const app2 = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: { secrets: { get: async () => undefined } as never },
    });
    try {
      const res = await app2.inject({ method: 'POST', url: '/ci/runs/refresh' });
      // Missing token is a clear 400, not a 500.
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('github_token_missing');
    } finally {
      await app2.close();
    }
  });

  it('lists runs newest first, 50 per page, with filters and job links', async () => {
    const { agent, repo } = await setup();
    const runs = Array.from({ length: 55 }, (_, i) =>
      run({}, new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString()),
    );
    github.workflowRuns[repo] = runs;
    for (const r of runs) github.artifacts[r.id] = artifact(agent.name, { findings_count: 0, critical: 0, warning: 0 });
    await refresh();

    const page1 = (await app.inject({ method: 'GET', url: `/ci/runs?repo=${encodeURIComponent(repo)}` })).json();
    const page2 = (await app.inject({ method: 'GET', url: `/ci/runs?repo=${encodeURIComponent(repo)}&page=2` })).json();
    // REQ-56 / REQ-57: 50 + 5, newest first, link to the GitHub run.
    expect([page1.items.length, page2.items.length, page1.total, page1.page_size]).toEqual([50, 5, 55, 50]);
    expect(page1.items[0].github_url).toBe(runs[54]!.html_url);
    expect(page1.items[0]).toMatchObject({ repo, agent_id: agent.id, agent: agent.name, status: 'no_findings' });

    const byStatus = (await app.inject({ method: 'GET', url: `/ci/runs?repo=${encodeURIComponent(repo)}&status=failed` })).json();
    const byAgent = (await app.inject({ method: 'GET', url: `/ci/runs?agent_id=${agent.id}` })).json();
    // Filters narrow the list.
    expect(byStatus.total).toBe(0);
    expect(byAgent.total).toBe(55);
    const bad = await app.inject({ method: 'GET', url: '/ci/runs?page=0' });
    // REQ-62: invalid query → 422.
    expect(bad.statusCode).toBe(422);
  });

  it('shows the latest run on the agent overview', async () => {
    const { agent, repo } = await setup();
    const r = run();
    github.workflowRuns[repo] = [r];
    github.artifacts[r.id] = artifact(agent.name);
    await refresh();
    const res = await app.inject({ method: 'GET', url: `/agents/${agent.id}/ci` });
    // REQ-37: status and link of the latest ingested run.
    expect(res.json().installations[0].latest_run).toMatchObject({ status: 'succeeded', github_url: r.html_url });
  });
});
