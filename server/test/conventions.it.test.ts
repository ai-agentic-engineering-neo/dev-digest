import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { RepoConventions } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import { MAX_FILE_CHARS, MAX_TOTAL_CHARS } from '../src/modules/conventions/constants.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = (env: 'test' | 'development' = 'test') =>
  loadConfig({ ...process.env, NODE_ENV: env } as NodeJS.ProcessEnv);
const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';

/** Only the two facade reads the conventions use case touches. */
const fakeIntel = (status: 'full' | 'failed' = 'full', samples: string[] = []): RepoIntel =>
  ({
    getIndexState: async (repoId: string) => ({
      repoId,
      status,
      degraded: status !== 'full',
      degradedReason: status === 'full' ? undefined : 'not_indexed',
    }),
    getConventionSamples: async (_id: string, n: number) => samples.slice(0, n),
  }) as unknown as RepoIntel;

d('GET /repos/:id/conventions (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let repoId: string;

  const app = (files: Record<string, string> | 'no-clone', env: 'test' | 'development' = 'test', intel = fakeIntel()) => {
    const git =
      files === 'no-clone'
        ? Object.assign(new MockGitClient(), {
            listFiles: async () => {
              throw new Error('ENOENT: clone missing');
            },
          })
        : new MockGitClient({ files });
    return buildApp({
      config: config(env),
      db: pg.handle.db,
      overrides: { embedder: new MockEmbedder(), git, repoIntel: intel },
    });
  };

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'conv-api', fullName: 'acme/conv-api' })
      .returning();
    repoId = repo!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('returns index state, samples and convention files that satisfy the RepoConventions contract', async () => {
    const a = await app(
      { 'CLAUDE.md': '# Rules', 'CONTRIBUTING.md': 'be nice', 'src/app.ts': 'not a convention file' },
      'test',
      fakeIntel('full', ['src/app.ts', 'src/db.ts']),
    );
    const res = await a.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(RepoConventions.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      repo_id: repoId,
      full_name: 'acme/conv-api',
      index: { status: 'full', degraded: false, reason: null },
      samples: ['src/app.ts', 'src/db.ts'],
      clone_available: true,
    });
    expect(body.files.map((f: { path: string }) => f.path)).toEqual(['CLAUDE.md', 'CONTRIBUTING.md']);
    expect(JSON.stringify(body)).not.toContain('clone_path');
  });

  it('applies the char budgets over HTTP', async () => {
    const big = 'z'.repeat(MAX_FILE_CHARS * 2);
    const a = await app({ 'CLAUDE.md': big, 'AGENTS.md': big, 'CONTRIBUTING.md': big, 'docs/CONTRIBUTING.md': big });
    const res = await a.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });
    const body = res.json();
    const total = body.files.reduce((n: number, f: { content: string }) => n + f.content.length, 0);
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_CHARS);
    expect(body.files.every((f: { content: string; truncated: boolean }) => f.truncated && f.content.length === MAX_FILE_CHARS)).toBe(true);
    expect(body.files.length + body.omitted_files.length).toBe(4);
    expect(body.omitted_files.length).toBeGreaterThan(0);
  });

  it('a repo without a clone is 200 with clone_available:false and no files; unindexed shows in index', async () => {
    const a = await app('no-clone', 'test', fakeIntel('failed'));
    const res = await a.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ clone_available: false, files: [], index: { status: 'failed', degraded: true } });
  });

  it('unknown repo → 404 not_found; non-uuid → 422', async () => {
    const a = await app({});
    const missing = await a.inject({ method: 'GET', url: `/repos/${UNKNOWN_UUID}/conventions` });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('not_found');
    const bad = await a.inject({ method: 'GET', url: '/repos/nope/conventions' });
    expect(bad.statusCode).toBe(422);
  });

  it('is capped at 30 requests/minute per client (rate limit is on outside NODE_ENV=test)', async () => {
    const a = await app({ 'CLAUDE.md': 'x' }, 'development');
    const codes: number[] = [];
    for (let i = 0; i < 31; i++) {
      codes.push((await a.inject({ method: 'GET', url: `/repos/${repoId}/conventions` })).statusCode);
    }
    expect(codes.slice(0, 30).every((c) => c === 200)).toBe(true);
    expect(codes[30]).toBe(429);
  });
});
