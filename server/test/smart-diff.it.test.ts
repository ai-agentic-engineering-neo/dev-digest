import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import type { SmartDiffResponse } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[smart-diff] Docker not available — skipping integration tests.');
}

const FILES = [
  { path: 'README.md', additions: 4, deletions: 1 },
  { path: 'server/pnpm-lock.yaml', additions: 200, deletions: 50 },
  { path: 'src/core.ts', additions: 30, deletions: 5 },
  { path: 'src/core.test.ts', additions: 20, deletions: 0 },
  { path: 'vitest.config.ts', additions: 2, deletions: 2 },
  { path: 'src/other.ts', additions: 6, deletions: 0 },
];

/**
 * M4 Smart Diff, DB-backed: GET /pulls/:id/smart-diff groups `pr_files` by
 * role and takes finding lines only from the latest review of each agent
 * (Rule L), non-dismissed, for files in the PR.
 */
d('smart diff (Testcontainers pg)', () => {
  let pg: PgFixture;
  let prId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const db = pg.handle.db;
    const [ws] = await db.select().from(t.workspaces);
    const workspaceId = ws!.id;

    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'smart', fullName: 'acme/smart' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 601,
        title: 'Smart diff PR',
        author: 'dev',
        branch: 'feat/smart',
        base: 'main',
        headSha: 'abc',
        filesCount: FILES.length,
        status: 'needs_review',
      })
      .returning();
    prId = pr!.id;
    await db.insert(t.prFiles).values(FILES.map((f) => ({ prId, ...f })));

    const agent = async (name: string) =>
      (
        await db
          .insert(t.agents)
          .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 'P' })
          .returning()
      )[0]!.id;
    const agentA = await agent('Smart A');
    const agentB = await agent('Smart B');
    const agentC = await agent('Smart C');

    const review = async (
      agentId: string | null,
      createdAt: string,
      findings: Array<{ file: string; line: number; dismissed?: boolean }>,
      kind: 'review' | 'summary' = 'review',
    ) => {
      const [rv] = await db
        .insert(t.reviews)
        .values({ workspaceId, prId, agentId, kind, createdAt: new Date(createdAt) })
        .returning();
      if (findings.length === 0) return;
      await db.insert(t.findings).values(
        findings.map((f, i) => ({
          reviewId: rv!.id,
          file: f.file,
          startLine: f.line,
          endLine: f.line,
          severity: 'WARNING',
          category: 'bug',
          title: `f${i}`,
          rationale: 'r',
          confidence: 0.9,
          dismissedAt: f.dismissed ? new Date() : null,
        })),
      );
    };

    // Agent A, older run: superseded, its finding must not count.
    await review(agentA, '2026-12-01T09:00:00Z', [{ file: 'src/core.ts', line: 99 }]);
    // Agent A, latest run: two findings on one line, one other line, one dismissed, one outside the PR.
    await review(agentA, '2026-12-01T10:00:00Z', [
      { file: 'src/core.ts', line: 12 },
      { file: 'src/core.ts', line: 12 },
      { file: 'src/core.ts', line: 3 },
      { file: 'src/core.ts', line: 30, dismissed: true },
      { file: 'src/gone.ts', line: 1 },
    ]);
    // A second agent counts alongside.
    await review(agentB, '2026-12-01T08:00:00Z', [{ file: 'src/core.test.ts', line: 7 }]);
    // A review without an agent counts on its own.
    await review(null, '2026-12-01T07:00:00Z', [{ file: 'vitest.config.ts', line: 2 }]);
    // Agent C: the latest run found nothing, so the older run's finding must not come back
    // (exercises the reviews ⟕ findings join: a review with zero findings still supersedes).
    await review(agentC, '2026-12-01T09:00:00Z', [{ file: 'src/other.ts', line: 5 }]);
    await review(agentC, '2026-12-01T10:00:00Z', []);
    // A summary review is never a source of finding lines.
    await review(agentB, '2026-12-01T11:00:00Z', [{ file: 'src/other.ts', line: 4 }], 'summary');
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        // No real keys: nothing here may reach a model or GitHub with a developer's stored keys.
        secrets: new MockSecretsProvider({}),
        git: new MockGitClient(),
        github: new MockGitHubClient({ pulls: [] }),
      },
    });
  }

  it('groups files by role in fixed order with Rule L finding lines', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = res.json() as SmartDiffResponse;

    expect(body.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    const paths = (role: string) => body.groups.find((g) => g.role === role)!.files.map((f) => f.path).sort();
    expect(paths('core')).toEqual(['src/core.ts', 'src/other.ts']);
    expect(paths('tests')).toEqual(['src/core.test.ts']);
    expect(paths('wiring')).toEqual(['vitest.config.ts']);
    expect(paths('docs')).toEqual(['README.md']);
    expect(paths('boilerplate')).toEqual(['server/pnpm-lock.yaml']);

    const lines = Object.fromEntries(body.groups.flatMap((g) => g.files).map((f) => [f.path, f.finding_lines]));
    expect(lines).toEqual({
      'src/core.ts': [3, 12],
      'src/other.ts': [],
      'src/core.test.ts': [7],
      'vitest.config.ts': [2],
      'README.md': [],
      'server/pnpm-lock.yaml': [],
    });

    expect(body.split_suggestion).toEqual({ too_big: false, total_lines: 320, proposed_splits: [] });
    expect(body.groups.flatMap((g) => g.files).some((f) => 'pseudocode_summary' in f)).toBe(false);
    await app.close();
  });

  it('404s for an unknown PR and 422s for a non-uuid id', async () => {
    const app = await makeApp();
    const missing = await app.inject({ method: 'GET', url: `/pulls/${randomUUID()}/smart-diff` });
    expect(missing.statusCode).toBe(404);
    const invalid = await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/smart-diff' });
    expect(invalid.statusCode).toBe(422);
    await app.close();
  });
});
