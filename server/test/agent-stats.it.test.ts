import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { AgentStats } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[agent-stats] Docker not available — skipping integration tests.');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

d('GET /agents/:id/stats (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let agentId: string;
  let repoId: string;

  beforeAll(async () => {
    pg = await startPg();
    const db = pg.handle.db;
    await seed(db);
    const [ws] = await db.select().from(t.workspaces);
    const workspaceId = ws!.id;

    const [agent] = await db
      .insert(t.agents)
      .values({ workspaceId, name: 'Stats Agent', provider: 'openai', model: 'gpt-4.1', systemPrompt: 'x' })
      .returning();
    const [other] = await db
      .insert(t.agents)
      .values({ workspaceId, name: 'Other Agent', provider: 'openai', model: 'gpt-4.1', systemPrompt: 'x' })
      .returning();
    agentId = agent!.id;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'stats', fullName: 'acme/stats' })
      .returning();
    repoId = repo!.id;
    const [pr] = await db
      .insert(t.pullRequests)
      .values({ workspaceId, repoId, number: 7, title: 'T', author: 'a', branch: 'b', base: 'main', headSha: 'abc' })
      .returning();

    const now = Date.now();
    type F = { severity: string; category: string; accepted?: boolean; dismissed?: boolean };
    async function run(opts: {
      agent: string;
      ago: number;
      cost?: number | null;
      duration?: number | null;
      findingsCount?: number | null;
      tokens?: [number | null, number | null];
      source?: 'local' | 'ci';
      status?: string;
      skills?: { id: string; name: string }[];
      findings?: F[];
    }) {
      const [row] = await db
        .insert(t.agentRuns)
        .values({
          workspaceId,
          agentId: opts.agent,
          prId: pr!.id,
          ranAt: new Date(now - opts.ago),
          costUsd: opts.cost ?? null,
          durationMs: opts.duration ?? null,
          findingsCount: opts.findingsCount ?? null,
          tokensIn: opts.tokens?.[0] ?? null,
          tokensOut: opts.tokens?.[1] ?? null,
          source: opts.source ?? 'local',
          status: opts.status ?? 'done',
        })
        .returning();
      if (opts.skills) {
        await db.insert(t.runTraces).values({
          runId: row!.id,
          trace: {
            prompt_assembly: {
              system: 's',
              user: 'u',
              skills_detail: opts.skills.map((s) => ({ ...s, version: 1, tokens: 10 })),
            },
          },
        });
      }
      if (opts.findings) {
        const [review] = await db
          .insert(t.reviews)
          .values({ workspaceId, prId: pr!.id, agentId: opts.agent, runId: row!.id, kind: 'review' })
          .returning();
        await db.insert(t.findings).values(
          opts.findings.map((f, i) => ({
            reviewId: review!.id,
            file: 'a.ts',
            startLine: i + 1,
            endLine: i + 1,
            severity: f.severity,
            category: f.category,
            title: 't',
            rationale: 'r',
            confidence: 0.9,
            acceptedAt: f.accepted ? new Date() : null,
            dismissedAt: f.dismissed ? new Date() : null,
          })),
        );
      }
    }

    // Current window (default 30 days).
    await run({
      agent: agentId, ago: HOUR, cost: 0.1, duration: 1000, findingsCount: 2, tokens: [100, 50],
      skills: [{ id: 's1', name: 'Skill One v2' }],
      findings: [
        { severity: 'CRITICAL', category: 'security', accepted: true },
        { severity: 'WARNING', category: 'style', dismissed: true },
      ],
    });
    await run({
      agent: agentId, ago: 2 * DAY, duration: 3000, findingsCount: 1,
      skills: [{ id: 's1', name: 'Skill One' }, { id: 's2', name: 'Skill Two' }],
      findings: [{ severity: 'SUGGESTION', category: 'style' }],
    });
    await run({ agent: agentId, ago: 3 * DAY, cost: 0.3, source: 'ci', status: 'failed' });
    // Previous window: counted only in *_prev.
    await run({
      agent: agentId, ago: 50 * DAY, cost: 0.5, findingsCount: 1,
      findings: [{ severity: 'CRITICAL', category: 'security' }],
    });
    // Another agent: never counted.
    await run({
      agent: other!.id, ago: HOUR, cost: 9, findingsCount: 1,
      skills: [{ id: 's9', name: 'Other' }],
      findings: [{ severity: 'CRITICAL', category: 'perf', accepted: true }],
    });

    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({
      config,
      db,
      overrides: { git: new MockGitClient({ diff: '' }), github: new MockGitHubClient() },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('aggregates the window, previous window, skills and recent runs', async () => {
    const res = await app.inject({ method: 'GET', url: `/agents/${agentId}/stats` });
    expect(res.statusCode).toBe(200);
    const s = res.json() as AgentStats;

    expect(s).toMatchObject({
      agent_id: agentId,
      agent_name: 'Stats Agent',
      window_days: 30,
      runs: 3,
      runs_prev: 1,
      findings_total: 3,
      accepted: 1,
      dismissed: 1,
      pending: 1,
      accept_rate: 0.5,
      dismiss_rate: 0.5,
      avg_findings_per_run: 1,
      avg_cost_usd_prev: 0.5,
      avg_latency_ms: 2000,
      findings_by_severity: { CRITICAL: 1, WARNING: 1, SUGGESTION: 1 },
      findings_by_category: [
        { category: 'style', count: 2 },
        { category: 'security', count: 1 },
      ],
      skills_usage: [
        { skill_id: 's1', name: 'Skill One v2', runs: 2, share: 1 },
        { skill_id: 's2', name: 'Skill Two', runs: 1, share: 0.5 },
      ],
    });
    expect(s.total_cost_usd).toBeCloseTo(0.4);
    expect(s.avg_cost_usd).toBeCloseTo(0.2);

    expect(s.trend.map((p) => p.value)).toEqual([0, 1, 2]);
    expect(s.runs_per_day).toHaveLength(30);
    expect(s.runs_per_day.reduce((n, p) => n + p.value, 0)).toBe(3);
    expect(s.runs_per_day.at(-1)!.label).toBe(new Date().toISOString().slice(0, 10));

    expect(s.findings_by_severity_weekly).toHaveLength(6);
    const weeklyTotal = s.findings_by_severity_weekly.reduce(
      (n, w) => n + w.CRITICAL + w.WARNING + w.SUGGESTION,
      0,
    );
    expect(weeklyTotal).toBe(3);
    for (const w of s.findings_by_severity_weekly) {
      expect(new Date(`${w.week_start}T00:00:00Z`).getUTCDay()).toBe(1); // Monday
    }

    expect(s.recent_runs).toHaveLength(4);
    expect(s.recent_runs[0]).toMatchObject({
      repo_id: repoId,
      pr_number: 7,
      tokens: 150,
      cost_usd: 0.1,
      findings: 2,
      source: 'local',
      status: 'done',
    });
    expect(s.recent_runs[2]).toMatchObject({ tokens: null, cost_usd: 0.3, findings: null, source: 'ci', status: 'failed' });
  });

  it('honours ?days= (a 1-day window holds only the newest run)', async () => {
    const res = await app.inject({ method: 'GET', url: `/agents/${agentId}/stats?days=1` });
    expect(res.statusCode).toBe(200);
    const s = res.json() as AgentStats;
    expect(s.window_days).toBe(1);
    expect(s.runs).toBe(1);
    expect(s.runs_per_day).toHaveLength(1);
    expect(s.findings_total).toBe(2);
    expect(s.skills_usage).toEqual([{ skill_id: 's1', name: 'Skill One v2', runs: 1, share: 1 }]);
  });

  it('404s an unknown agent and 422s an out-of-range window', async () => {
    const missing = await app.inject({ method: 'GET', url: `/agents/${randomUUID()}/stats` });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('not_found');
    const bad = await app.inject({ method: 'GET', url: `/agents/${agentId}/stats?days=0` });
    expect(bad.statusCode).toBe(422);
    const big = await app.inject({ method: 'GET', url: `/agents/${agentId}/stats?days=366` });
    expect(big.statusCode).toBe(422);
  });
});
