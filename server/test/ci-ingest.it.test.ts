/**
 * CI run ingest against Postgres (SPEC-06 AC-29 to AC-32, AC-36, AC-38).
 * Runs and artifacts come from a MockGitHubClient; nothing calls GitHub.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, and, inArray } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitHubClient } from '../src/adapters/mocks.js';
import type { WorkflowRunMeta } from '../src/modules/ci/domain.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

let ids = 9_000_000 + (Date.now() % 100_000) * 10;
const nextId = () => ids++;

const artifact = (over: object = {}) =>
  JSON.stringify({
    findings_count: 2,
    critical: 1,
    warning: 1,
    suggestion: 0,
    blockers: 1,
    verdict: 'request_changes',
    cost_usd: 0.02,
    duration_ms: 2000,
    agent: 'A',
    version: '1',
    pr_number: 1,
    ...over,
  });

d('CI ingest (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const run = (id: number, over: Partial<WorkflowRunMeta> = {}): WorkflowRunMeta => ({
    id,
    conclusion: 'success',
    html_url: `https://github.com/acme/x/actions/runs/${id}`,
    head_sha: 'abc123',
    pr_number: 7,
    head_repo: '',  // filled with the installation repo by setup()
    event: 'pull_request',
    run_started_at: new Date(Date.now() - 3600_000).toISOString(),
    created_at: new Date(Date.now() - 3700_000).toISOString(),
    ...over,
  });

  async function setup(runs: WorkflowRunMeta[], files: Record<number, string | null> = {}) {
    const name = `ing-${seq++}-${Date.now()}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, defaultBranch: 'main' })
      .returning();
    const [agent] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name: `Ingest ${name}`, provider: 'openrouter', model: 'm', systemPrompt: 'x' })
      .returning();
    const [inst] = await pg.handle.db
      .insert(t.ciInstallations)
      .values({ workspaceId, agentId: agent!.id, repo: repo!.fullName, targetType: 'gha', state: 'active' })
      .returning();
    const artifacts: Record<number, { id: number; size_bytes: number; expired: boolean }> = {};
    const artifactFiles: Record<number, string> = {};
    for (const r of runs) {
      const text = files[r.id];
      if (text) {
        artifacts[r.id] = { id: r.id, size_bytes: text.length, expired: false };
        artifactFiles[r.id] = text;
      }
    }
    const gh = new MockGitHubClient({ workflowRuns: runs.map((r) => ({ ...r, head_repo: r.head_repo || `acme/${name}` })), artifacts, artifactFiles });
    const app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { github: gh, githubActions: gh },
    });
    return { app, gh, repo: repo!, agent: agent!, inst: inst! };
  }

  const refresh = (app: Awaited<ReturnType<typeof buildApp>>, manual = true) =>
    app.inject({ method: 'POST', url: '/ci/refresh', payload: { manual } });

  it('AC-29 / AC-30 / AC-31: two runs are ingested once, linked to agent_runs with no PR, and the PR history is unchanged', async () => {
    const r1 = nextId();
    const r2 = nextId();
    const { app, repo, agent } = await setup([run(r1), run(r2)], { [r1]: artifact(), [r2]: artifact({ findings_count: 0, verdict: 'approve', blockers: 0 }) });
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo.id,
        number: 7,
        title: 'Seven',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc123',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'open',
      })
      .returning();
    const before = (await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/runs` })).json();

    const first = (await refresh(app)).json();
    expect(first.ingested).toBe(2);
    await refresh(app);
    await refresh(app);

    const rows = await pg.handle.db.select().from(t.ciRuns).where(eq(t.ciRuns.agentId, agent.id));
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.agentRunId !== null)).toBe(true);
    const agentRuns = await pg.handle.db
      .select()
      .from(t.agentRuns)
      .where(and(eq(t.agentRuns.agentId, agent.id), eq(t.agentRuns.source, 'ci')));
    expect(agentRuns).toHaveLength(2);
    expect(agentRuns.every((r) => r.prId === null && r.status === 'done')).toBe(true);
    expect((await app.inject({ method: 'GET', url: `/pulls/${pr!.id}/runs` })).json()).toEqual(before);

    const list = (await app.inject({ method: 'GET', url: `/ci/runs?agent_id=${agent.id}` })).json();
    expect(list.runs.map((x: { status: string }) => x.status).sort()).toEqual(['no_findings', 'succeeded']);
    expect(list.runs[0]).toMatchObject({ pr_title: 'Seven', repo_id: repo.id, agent: agent.name });
  });

  it('AC-32: failure with no artifact is failed / no_artifact; skipped and success with no artifact store nothing', async () => {
    const f = nextId();
    const s = nextId();
    const ok = nextId();
    const { app } = await setup([run(f, { conclusion: 'failure' }), run(s, { conclusion: 'skipped' }), run(ok)]);
    await refresh(app);
    // The mock lists the same runs for every installation, so look the rows up by run id.
    const rows = await pg.handle.db.select().from(t.ciRuns).where(inArray(t.ciRuns.githubRunId, [f, s, ok]));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ githubRunId: f, status: 'failed', reason: 'no_artifact' });
  });

  it('AC-36: filters by agent, orders newest first, caps at 200 with truncated, and calls no GitHub', async () => {
    const { app, gh, agent, inst, repo } = await setup([]);
    const base = Date.now() - 3600_000;
    await pg.handle.db.insert(t.ciRuns).values(
      Array.from({ length: 201 }, (_, i) => ({
        workspaceId,
        ciInstallationId: inst.id,
        agentId: agent.id,
        githubRunId: nextId(),
        repo: repo.fullName,
        ranAt: new Date(base + i * 1000),
        status: 'succeeded',
        source: 'ci',
      })),
    );
    const res = (await app.inject({ method: 'GET', url: `/ci/runs?agent_id=${agent.id}` })).json();
    expect(res.runs).toHaveLength(200);
    expect(res.truncated).toBe(true);
    const times = res.runs.map((r: { ran_at: string }) => Date.parse(r.ran_at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(gh.calls).toHaveLength(0);
  });

  it('AC-38: an agent_id of another workspace answers 404', async () => {
    const { app } = await setup([]);
    const [ws2] = await pg.handle.db.insert(t.workspaces).values({ name: 'other-ing' }).returning();
    const [foreign] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: ws2!.id, name: 'foreign', provider: 'openrouter', model: 'm', systemPrompt: 'x' })
      .returning();
    const res = await app.inject({ method: 'GET', url: `/ci/runs?agent_id=${foreign!.id}` });
    expect(res.statusCode).toBe(404);
  });
});
