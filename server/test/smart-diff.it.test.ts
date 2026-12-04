import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { SmartDiff } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { createPr, createReviewWithFindings, createWorkspace } from './helpers/pr-fixtures.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/** GitHub mock that records every call — the endpoint must make none. */
class SpyGitHub extends MockGitHubClient {
  calls = 0;
  override async getPullRequest(...a: Parameters<MockGitHubClient['getPullRequest']>) {
    this.calls++;
    return super.getPullRequest(...a);
  }
  override async listPullRequests(...a: Parameters<MockGitHubClient['listPullRequests']>) {
    this.calls++;
    return super.listPullRequests(...a);
  }
}

const FILES = [
  { path: 'src/app.ts', additions: 10, deletions: 2 },
  { path: 'src/app.test.ts', additions: 3, deletions: 0 },
  { path: 'src/index.ts', additions: 1, deletions: 1 },
  { path: 'README.md', additions: 2, deletions: 0 },
  { path: 'pnpm-lock.yaml', additions: 50, deletions: 40 },
];

d('GET /pulls/:id/smart-diff (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  const github = new SpyGitHub();
  const llm = new MockLLMProvider('openai', {});

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const app = () =>
    buildApp({ config: config(), db: pg.handle.db, overrides: { github, llm: { openai: llm } } });

  it('own PR: 200, parses as SmartDiff, head_sha = files_head_sha, five groups, no GitHub/LLM calls', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, {
      headSha: 'newer-head',
      filesHeadSha: 'rev-1',
      files: FILES,
    });
    const a = await app();
    const res = await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = SmartDiff.parse(res.json());
    expect(body.head_sha).toBe('rev-1');
    expect(body.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    expect(body.groups.map((g) => g.files.map((f) => f.path))).toEqual([
      ['src/app.ts'],
      ['src/app.test.ts'],
      ['src/index.ts'],
      ['README.md'],
      ['pnpm-lock.yaml'],
    ]);
    expect(body.split_suggestion).toEqual({ too_big: false, total_lines: 109, proposed_splits: [] });
    expect(JSON.stringify(res.json())).not.toContain('patch');
    expect(github.calls).toBe(0);
    expect(llm.calls).toHaveLength(0);
    await a.close();
  });

  it('foreign workspace PR -> 404; unknown id -> 404', async () => {
    const foreign = await createWorkspace(pg.handle.db);
    const { pr } = await createPr(pg.handle.db, foreign.id, { filesHeadSha: 'rev-1', files: FILES });
    const a = await app();
    const res = await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    const unknown = await a.inject({ method: 'GET', url: `/pulls/${randomUUID()}/smart-diff` });
    expect(unknown.statusCode).toBe(404);
    await a.close();
  });

  it('PR without files: 200 with five empty groups', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, { filesHeadSha: 'rev-1' });
    const a = await app();
    const res = await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = SmartDiff.parse(res.json());
    expect(body.groups).toHaveLength(5);
    expect(body.groups.every((g) => g.files.length === 0)).toBe(true);
    await a.close();
  });

  it('unproven revision: head_sha null and no finding_lines even when a review exists', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, { filesHeadSha: null, files: FILES });
    await createReviewWithFindings(pg.handle.db, {
      workspaceId,
      prId: pr.id,
      agentId: randomUUID(),
      headSha: null,
      findings: [{ file: 'src/app.ts', startLine: 5 }],
    });
    const a = await app();
    const body = SmartDiff.parse(
      (await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` })).json(),
    );
    expect(body.head_sha).toBeNull();
    expect(body.groups.flatMap((g) => g.files).every((f) => f.finding_lines.length === 0)).toBe(true);
    await a.close();
  });

  it('finding_lines: only open findings of the latest SHA-matched review per agent', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, { filesHeadSha: 'rev-1', files: FILES });
    const agentA = randomUUID();
    const agentB = randomUUID();
    const agentC = randomUUID();
    const older = new Date('2026-01-01T00:00:00Z');
    const newer = new Date('2026-01-02T00:00:00Z');
    const ids = { workspaceId, prId: pr.id };

    // agent A: old review (superseded) + latest review
    await createReviewWithFindings(pg.handle.db, {
      ...ids, agentId: agentA, headSha: 'rev-1', createdAt: older,
      findings: [{ file: 'src/app.ts', startLine: 99 }],
    });
    await createReviewWithFindings(pg.handle.db, {
      ...ids, agentId: agentA, headSha: 'rev-1', createdAt: newer,
      findings: [
        { file: 'src/app.ts', startLine: 7 },
        { file: 'src/app.ts', startLine: 3 },
        { file: 'src/app.ts', startLine: 3 }, // duplicate line -> distinct
        { file: 'src/app.ts', startLine: 20, acceptedAt: new Date() }, // accepted -> not open
        { file: 'src/app.ts', startLine: 21, dismissedAt: new Date() }, // dismissed -> not open
        { file: 'src/app.test.ts', startLine: 2 },
        { file: 'not/in/pr.ts', startLine: 1 }, // file not in the PR
      ],
    });
    // agent B: latest review is for ANOTHER revision -> excluded
    await createReviewWithFindings(pg.handle.db, {
      ...ids, agentId: agentB, headSha: 'rev-0', createdAt: newer,
      findings: [{ file: 'src/app.ts', startLine: 1 }],
    });
    // agent C: legacy NULL head_sha -> excluded
    await createReviewWithFindings(pg.handle.db, {
      ...ids, agentId: agentC, headSha: null, createdAt: newer,
      findings: [{ file: 'src/index.ts', startLine: 4 }],
    });
    // agent A: a NEWER summary-kind review never supersedes the latest review
    await createReviewWithFindings(pg.handle.db, {
      ...ids, agentId: agentA, headSha: 'rev-1', kind: 'summary',
      createdAt: new Date('2026-01-03T00:00:00Z'),
      findings: [{ file: 'README.md', startLine: 1 }],
    });

    const a = await app();
    const body = SmartDiff.parse(
      (await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` })).json(),
    );
    const lines = Object.fromEntries(body.groups.flatMap((g) => g.files).map((f) => [f.path, f.finding_lines]));
    expect(lines['src/app.ts']).toEqual([3, 7]);
    expect(lines['src/app.test.ts']).toEqual([2]);
    expect(lines['src/index.ts']).toEqual([]);
    expect(lines['README.md']).toEqual([]);
    await a.close();
  });

  it('NULL-agent reviews share ONE bucket: only the newest one contributes (client mirrors this)', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, { filesHeadSha: 'rev-1', files: FILES });
    const ids = { workspaceId, prId: pr.id, agentId: null, headSha: 'rev-1' };
    await createReviewWithFindings(pg.handle.db, {
      ...ids, createdAt: new Date('2026-01-01T00:00:00Z'),
      findings: [{ file: 'src/app.ts', startLine: 4 }],
    });
    await createReviewWithFindings(pg.handle.db, {
      ...ids, createdAt: new Date('2026-01-02T00:00:00Z'),
      findings: [{ file: 'src/app.ts', startLine: 8 }],
    });
    const a = await app();
    const body = SmartDiff.parse(
      (await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` })).json(),
    );
    expect(body.groups[0]!.files[0]!.finding_lines).toEqual([8]);
    await a.close();
  });

  it('a review of another workspace on the same PR id never leaks into finding_lines', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, { filesHeadSha: 'rev-1', files: FILES });
    const foreign = await createWorkspace(pg.handle.db);
    await createReviewWithFindings(pg.handle.db, {
      workspaceId: foreign.id, prId: pr.id, agentId: randomUUID(), headSha: 'rev-1',
      findings: [{ file: 'src/app.ts', startLine: 5 }],
    });
    const a = await app();
    const body = SmartDiff.parse(
      (await a.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` })).json(),
    );
    expect(body.groups[0]!.files[0]!.finding_lines).toEqual([]);
    await a.close();
  });
});
