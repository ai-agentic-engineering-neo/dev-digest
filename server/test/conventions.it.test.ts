import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { ConventionCandidate, ExtractConventionsResult } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/index.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[conventions] Docker not available — skipping integration tests.');

const FILES: Record<string, string> = {
  'tsconfig.json': '{ "compilerOptions": { "strict": true } }',
  'src/api/users.ts':
    'export async function getUser(id: string) {\n  const user = await db.users.find(id);\n  return user;\n}',
  'src/lib/redis.ts': 'export const redis = new Redis(config.redisUrl);',
};

const EXTRACTION = {
  conventions: [
    {
      rule: 'Always use async/await instead of .then() chains',
      evidence_path: 'src/api/users.ts',
      evidence_snippet: 'const user = await db.users.find(id);',
      confidence: 0.91,
    },
    {
      rule: 'Redis access goes through the src/lib/redis.ts singleton',
      evidence_path: 'src/lib/redis.ts',
      evidence_snippet: 'export const redis = new Redis(config.redisUrl);',
      confidence: 0.85,
    },
    {
      rule: 'Fabricated snippet',
      evidence_path: 'src/api/users.ts',
      evidence_snippet: 'return users.then((u) => u.name);',
      confidence: 0.99,
    },
    {
      rule: 'Unknown file',
      evidence_path: 'src/secret/hidden.ts',
      evidence_snippet: 'export const hidden = true;',
      confidence: 0.99,
    },
  ],
};

const repoIntel = {
  getConventionSamples: async () => ['src/api/users.ts', 'src/lib/redis.ts'],
} as unknown as RepoIntel;

d('conventions extractor (Testcontainers pg)', () => {
  let pg: PgFixture;
  let repoId: string;
  let llm: MockLLMProvider;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({
        workspaceId: ws!.id,
        owner: 'acme',
        name: 'conv-api',
        fullName: 'acme/conv-api',
        clonePath: '/clones/acme/conv-api',
      })
      .returning();
    repoId = repo!.id;

    llm = new MockLLMProvider('openai', { structuredBySchema: { ConventionExtraction: EXTRACTION } });
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient({ files: FILES }),
        github: new MockGitHubClient(),
        llm: { openai: llm },
        repoIntel,
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function extract(): Promise<ExtractConventionsResult> {
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(res.statusCode).toBe(200);
    return res.json();
  }

  async function list(): Promise<ConventionCandidate[]> {
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });
    expect(res.statusCode).toBe(200);
    return res.json();
  }

  it('extracts with the configured feature model and keeps only verified candidates', async () => {
    const put = await app.inject({
      method: 'PUT',
      url: '/settings',
      payload: { feature_models: { conventions: { provider: 'openai', model: 'cheap-model' } } },
    });
    expect(put.statusCode).toBe(200);

    const result = await extract();

    expect(result.sampled_files).toBe(3);
    expect(result.candidates.map((c) => c.rule)).toEqual([
      'Always use async/await instead of .then() chains',
      'Redis access goes through the src/lib/redis.ts singleton',
    ]);
    expect(result.candidates.every((c) => !c.accepted)).toBe(true);
    expect(await list()).toEqual(result.candidates);

    const call = llm.calls.filter((c) => c.method === 'completeStructured').at(-1);
    expect(call?.req).toMatchObject({ model: 'cheap-model', schemaName: 'ConventionExtraction' });
  });

  it('edits the rule text and accepts / rejects one candidate', async () => {
    const [first] = await list();
    const res = await app.inject({
      method: 'PATCH',
      url: `/conventions/${first!.id}`,
      payload: { rule: 'Use async/await, never .then()', accepted: true },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ rule: 'Use async/await, never .then()', accepted: true });

    const reject = await app.inject({
      method: 'PATCH',
      url: `/conventions/${first!.id}`,
      payload: { accepted: false },
    });
    expect(reject.json()).toMatchObject({ rule: 'Use async/await, never .then()', accepted: false });
  });

  it('rejects an empty patch and an unknown id', async () => {
    const [first] = await list();
    const empty = await app.inject({ method: 'PATCH', url: `/conventions/${first!.id}`, payload: {} });
    expect(empty.statusCode).toBeGreaterThanOrEqual(400);
    expect(empty.statusCode).toBeLessThan(500);

    const missing = await app.inject({
      method: 'PATCH',
      url: '/conventions/00000000-0000-0000-0000-000000000000',
      payload: { accepted: true },
    });
    expect(missing.statusCode).toBe(404);
  });

  it('accepts and deselects all candidates of the repo', async () => {
    const all = await app.inject({
      method: 'PATCH',
      url: `/repos/${repoId}/conventions`,
      payload: { accepted: true },
    });
    expect(all.statusCode).toBe(200);
    expect((all.json() as ConventionCandidate[]).every((c) => c.accepted)).toBe(true);

    const none = await app.inject({
      method: 'PATCH',
      url: `/repos/${repoId}/conventions`,
      payload: { accepted: false },
    });
    expect((none.json() as ConventionCandidate[]).every((c) => !c.accepted)).toBe(true);
  });

  it('rejecting a candidate discards it', async () => {
    const [first, second] = await list();
    const res = await app.inject({ method: 'DELETE', url: `/conventions/${second!.id}` });
    expect(res.statusCode).toBe(200);
    expect((await list()).map((c) => c.id)).toEqual([first!.id]);

    const again = await app.inject({ method: 'DELETE', url: `/conventions/${second!.id}` });
    expect(again.statusCode).toBe(404);
  });

  it('a re-scan replaces every candidate of the repo', async () => {
    const before = await list();
    const after = (await extract()).candidates;
    expect(after).toHaveLength(2);
    expect(after.map((c) => c.id).some((id) => before.some((b) => b.id === id))).toBe(false);
    expect(after[0]!.rule).toBe('Always use async/await instead of .then() chains');
  });

  it('404s for a repo outside the workspace', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/repos/00000000-0000-0000-0000-000000000000/conventions/extract',
    });
    expect(res.statusCode).toBe(404);
  });

  it('409s when the repo is not cloned', async () => {
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'acme', name: 'raw', fullName: 'acme/raw' })
      .returning();
    const res = await app.inject({ method: 'POST', url: `/repos/${repo!.id}/conventions/extract` });
    expect(res.statusCode).toBe(409);
  });
});
