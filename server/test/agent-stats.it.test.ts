import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder, MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { AgentStats } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[agent-stats] Docker not available — skipping integration tests.');
}

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

/**
 * M4 agent Stats, DB-backed: every number in GET /agents/:id/stats comes from
 * runs, findings and traces of this agent only, inside the right window.
 */
d('agent stats (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let agentId: string;
  let foreignAgentId: string;
  let prNumber: number;
  let repoId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces);
    workspaceId = ws!.id;

    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'stats', fullName: 'acme/stats' })
      .returning();
    repoId = repo!.id;
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: 501,
        title: 'Stats PR',
        author: 'dev',
        branch: 'feat/x',
        base: 'main',
        headSha: 'abc',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    prNumber = pr!.number;

    const agent = async (name: string, ws = workspaceId) =>
      (
        await db
          .insert(t.agents)
          .values({ workspaceId: ws, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'P' })
          .returning()
      )[0]!.id;
    agentId = await agent('Stats Agent');
    const otherAgentId = await agent('Other Agent');
    const [ws2] = await db.insert(t.workspaces).values({ name: 'other-ws' }).returning();
    foreignAgentId = await agent('Foreign Agent', ws2!.id);

    const insertRun = async (
      agent: string,
      days: number,
      over: Partial<typeof t.agentRuns.$inferInsert> = {},
    ) =>
      (
        await db
          .insert(t.agentRuns)
          .values({
            workspaceId,
            agentId: agent,
            prId: pr!.id,
            ranAt: ago(days),
            status: 'done',
            durationMs: 1000,
            costUsd: 0.01,
            source: 'local',
            ...over,
          })
          .returning()
      )[0]!.id;
    const insertFindings = async (
      runId: string,
      agent: string,
      rows: Array<{ severity: string; category: string; outcome?: 'accepted' | 'dismissed' }>,
    ) => {
      const [review] = await db
        .insert(t.reviews)
        .values({ workspaceId, prId: pr!.id, agentId: agent, runId, kind: 'review' })
        .returning();
      await db.insert(t.findings).values(
        rows.map((r, i) => ({
          reviewId: review!.id,
          file: 'src/a.ts',
          startLine: i + 1,
          endLine: i + 1,
          severity: r.severity,
          category: r.category,
          title: `f${i}`,
          rationale: 'r',
          confidence: 0.9,
          acceptedAt: r.outcome === 'accepted' ? new Date() : null,
          dismissedAt: r.outcome === 'dismissed' ? new Date() : null,
        })),
      );
    };

    // Current window: two done runs, one failed.
    const r1 = await insertRun(agentId, 1, { costUsd: 0.04, durationMs: 6000, tokensIn: 1000, tokensOut: 500, findingsCount: 3 });
    const r2 = await insertRun(agentId, 2, { costUsd: 0.02, durationMs: 2000, source: 'ci', findingsCount: 1 });
    await insertRun(agentId, 3, { status: 'failed', costUsd: null, durationMs: null });
    // Previous window only (30–59 days ago), and outside both.
    const r4 = await insertRun(agentId, 45, { costUsd: 0.05 });
    await insertRun(agentId, 90, { costUsd: 1 });
    // Another agent's run: never counted.
    const other = await insertRun(otherAgentId, 1, { costUsd: 9 });

    await insertFindings(r1, agentId, [
      { severity: 'CRITICAL', category: 'security', outcome: 'accepted' },
      { severity: 'WARNING', category: 'security', outcome: 'dismissed' },
      { severity: 'SUGGESTION', category: 'style' },
    ]);
    await insertFindings(r2, agentId, [{ severity: 'WARNING', category: 'perf', outcome: 'accepted' }]);
    await insertFindings(r4, agentId, [{ severity: 'CRITICAL', category: 'bug', outcome: 'accepted' }]);
    await insertFindings(other, otherAgentId, [{ severity: 'CRITICAL', category: 'bug', outcome: 'dismissed' }]);

    // r1: post-M3 trace with two skills; r2: post-M3 trace without skills (no `skills_used`).
    await db.insert(t.runTraces).values([
      {
        runId: r1,
        trace: {
          prompt_assembly: {
            system: 's',
            skills: '### a',
            skills_used: [
              { id: 's1', name: 'secret-leakage-gate', version: 1, tokens: 10 },
              { id: 's2', name: 'lethal-trifecta', version: 2, tokens: 12 },
            ],
          },
        },
      },
      { runId: r2, trace: { prompt_assembly: { system: 's', skills: null } } },
    ]);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git: new MockGitClient(), llm: { openai: new MockLLMProvider('openai') } },
    });
  }

  it('returns exact numbers for this agent only, inside the right windows', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/agents/${agentId}/stats` });
    expect(res.statusCode).toBe(200);
    const s = res.json() as AgentStats;

    expect(s.window_days).toBe(30);
    expect(s.runs_30d).toBe(3);
    expect(s.runs_by_day).toHaveLength(30);
    expect(s.runs_by_day.reduce((n, p) => n + p.value, 0)).toBe(3);
    expect(s.avg_cost_usd).toBeCloseTo(0.03);
    expect(s.avg_cost_delta_usd).toBeCloseTo(-0.02);
    expect(s.avg_duration_ms).toBe(4000);

    expect(s.accepted).toBe(2);
    expect(s.dismissed).toBe(1);
    expect(s.accept_rate).toBeCloseTo(2 / 3);
    expect(s.findings_by_category).toEqual([
      { category: 'security', count: 2 },
      { category: 'perf', count: 1 },
      { category: 'style', count: 1 },
    ]);
    const total = (k: 'critical' | 'warning' | 'suggestion') => s.severity_by_week.reduce((n, w) => n + w[k], 0);
    expect(s.severity_by_week).toHaveLength(6);
    expect([total('critical'), total('warning'), total('suggestion')]).toEqual([1, 2, 1]);

    expect(s.skills.traced_runs).toBe(2);
    expect(s.skills.items).toEqual([
      { skill_id: 's2', name: 'lethal-trifecta', runs: 1, share: 0.5 },
      { skill_id: 's1', name: 'secret-leakage-gate', runs: 1, share: 0.5 },
    ]);

    expect(s.recent_runs).toHaveLength(5);
    expect(s.recent_runs.map((r) => r.status)).toEqual(['done', 'done', 'failed', 'done', 'done']);
    expect(s.recent_runs[0]).toMatchObject({ source: 'local', tokens: 1500, cost_usd: 0.04, findings: 3, pr_number: prNumber, repo_id: repoId });
    expect(s.recent_runs[1]).toMatchObject({ source: 'ci', tokens: null });
    await app.close();
  });

  it('404s for an unknown agent and for another workspace\'s agent', async () => {
    const app = await makeApp();
    const missing = await app.inject({ method: 'GET', url: '/agents/00000000-0000-0000-0000-000000000000/stats' });
    expect(missing.statusCode).toBe(404);
    const foreign = await app.inject({ method: 'GET', url: `/agents/${foreignAgentId}/stats` });
    expect(foreign.statusCode).toBe(404);
    await app.close();
  });

  it('an agent without runs gets an all-empty payload', async () => {
    const app = await makeApp();
    const [fresh] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name: 'Fresh Agent', provider: 'openai', model: 'gpt-4.1', systemPrompt: 'P' })
      .returning();
    const s = (await app.inject({ method: 'GET', url: `/agents/${fresh!.id}/stats` })).json() as AgentStats;
    expect(s).toMatchObject({
      runs_30d: 0,
      avg_cost_usd: null,
      avg_cost_delta_usd: null,
      avg_duration_ms: null,
      accept_rate: null,
      findings_by_category: [],
      skills: { traced_runs: 0, items: [] },
      recent_runs: [],
    });
    await app.close();
  });
});
