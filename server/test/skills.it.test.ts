import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { strToU8, zipSync } from 'fflate';
import type { FastifyInstance } from 'fastify';
import type { Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { DrizzleSkillRepository } from '../src/modules/skills/infrastructure/drizzle-skill.repository.js';
import { DrizzleAgentSkillsReader } from '../src/modules/agents/infrastructure/drizzle-agent-skills.reader.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[skills] Docker not available — skipping integration tests.');
}

const GHOST = '00000000-0000-0000-0000-000000000000';

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "x",
   redisUrl: x,`;

const finding = (id: string, category: 'security' | 'bug') => ({
  id,
  severity: 'WARNING' as const,
  category,
  title: `Finding ${id}`,
  file: 'src/config.ts',
  start_line: 11,
  end_line: 11,
  rationale: 'because',
  confidence: 0.9,
  kind: 'finding' as const,
});

const REVIEW: Review = {
  verdict: 'comment',
  summary: 'two findings',
  score: 70,
  findings: [finding('one', 'security'), finding('two', 'bug')],
};

d('skills (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let foreignWorkspaceId: string;
  let foreignSkillId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const { db } = pg.handle;
    const [ws] = await db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    workspaceId = ws!.id;
    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning();
    foreignWorkspaceId = other!.id;
    const [foreign] = await db
      .insert(t.skills)
      .values({
        workspaceId: foreignWorkspaceId,
        name: 'foreign',
        description: '',
        type: 'custom',
        source: 'manual',
        body: 'secret',
      })
      .returning();
    foreignSkillId = foreign!.id;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        github: new MockGitHubClient(),
        // The intent step of a run must never read real keys and reach OpenRouter.
        secrets: new MockSecretsProvider(),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const get = (url: string) => app.inject({ method: 'GET', url });
  const post = (url: string, payload?: object) =>
    app.inject({ method: 'POST', url, ...(payload ? { payload } : {}) });
  const put = (url: string, payload: object) => app.inject({ method: 'PUT', url, payload });

  async function createSkill(name: string, extra: Record<string, unknown> = {}) {
    const res = await post('/skills', {
      name,
      description: `Flag ${name}`,
      type: 'rubric',
      body: `Body of ${name}`,
      ...extra,
    });
    expect(res.statusCode).toBe(201);
    return res.json() as { id: string; name: string; version: number };
  }

  async function createAgent(name: string) {
    const res = await post('/agents', {
      name,
      provider: 'openai',
      model: 'gpt-4o-mini',
      system_prompt: 'Review.',
      repo_intel: false,
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().skill_count).toBe(0);
    return res.json().id as string;
  }

  it('CRUD, with a unique name per workspace', async () => {
    const created = await createSkill('  crud  ');
    expect(created).toMatchObject({ name: 'crud', source: 'manual', enabled: true, version: 1 });

    expect((await get(`/skills/${created.id}`)).json()).toMatchObject({ body: 'Body of   crud  ' });
    const list = (await get('/skills')).json() as { id: string }[];
    expect(list.find((s) => s.id === created.id)).toMatchObject({
      used_by_count: 0,
      pull_rate: null,
      accept_rate: null,
    });

    const dup = await post('/skills', { name: 'crud', description: '', type: 'custom', body: 'b' });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('skill_name_taken');

    const second = await createSkill('crud-2');
    expect((await put(`/skills/${second.id}`, { name: 'crud' })).statusCode).toBe(409);
    expect((await put(`/skills/${second.id}`, { name: 'crud-2' })).statusCode).toBe(200);

    // A name taken in another workspace is free here.
    await createSkill('foreign');

    const del = await app.inject({ method: 'DELETE', url: `/skills/${created.id}` });
    expect(del.json()).toEqual({ ok: true });
    expect((await get(`/skills/${created.id}`)).statusCode).toBe(404);
    expect((await get(`/skills/${created.id}`)).json().error.code).toBe('skill_not_found');
  });

  it('two concurrent creates of one name yield one 201 and one 409', async () => {
    const body = { name: 'race', description: '', type: 'custom', body: 'b' };
    const codes = (await Promise.all([post('/skills', body), post('/skills', body)])).map(
      (r) => r.statusCode,
    );
    expect(codes.sort()).toEqual([201, 409]);
  });

  it('the unique index rejects a writer that skips the name check', async () => {
    const repo = new DrizzleSkillRepository(pg.handle.db);
    const skill = {
      name: 'unguarded',
      description: '',
      type: 'custom' as const,
      source: 'manual' as const,
      body: 'b',
      enabled: true,
      version: 1,
    };
    await repo.insert(workspaceId, skill);
    await expect(repo.insert(workspaceId, skill)).rejects.toMatchObject({ code: 'skill_name_taken' });
    const other = await repo.insert(workspaceId, { ...skill, name: 'unguarded-other' });
    await expect(repo.update(workspaceId, other.id, { name: 'unguarded' })).rejects.toMatchObject({
      code: 'skill_name_taken',
    });
  });

  it('validates the input', async () => {
    const base = { name: 'v', description: '', type: 'custom', body: 'b' };
    for (const bad of [{ name: '  ' }, { name: 'n'.repeat(81) }, { body: '' }, { body: 'x'.repeat(32_001) }, { type: 'nope' }]) {
      expect((await post('/skills', { ...base, ...bad })).statusCode).toBe(422);
    }
    expect((await get('/skills/not-a-uuid')).statusCode).toBe(422);
  });

  it('versions: only a body change bumps, with note; restore appends', async () => {
    const { id } = await createSkill('versions');

    const same = await put(`/skills/${id}`, { enabled: false, description: 'new', note: 'ignored' });
    expect(same.json()).toMatchObject({ version: 1, enabled: false, description: 'new' });
    expect((await put(`/skills/${id}`, {})).json().version).toBe(1);

    expect((await put(`/skills/${id}`, { body: 'v2', note: 'Sharper' })).json().version).toBe(2);
    expect((await put(`/skills/${id}`, { body: 'v3' })).json().version).toBe(3);

    const restored = await post(`/skills/${id}/versions/1/restore`);
    expect(restored.statusCode).toBe(200);
    expect(restored.json()).toMatchObject({ version: 4, body: 'Body of versions', enabled: false });

    const versions = (await get(`/skills/${id}/versions`)).json() as Record<string, unknown>[];
    expect(versions.map((v) => [v.version, v.note, v.body])).toEqual([
      [4, 'Restored from v1', 'Body of versions'],
      [3, 'Edited', 'v3'],
      [2, 'Sharper', 'v2'],
      [1, 'Initial version', 'Body of versions'],
    ]);
    expect(typeof versions[0]!.created_at).toBe('string');

    const missing = await post(`/skills/${id}/versions/99/restore`);
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('skill_not_found');
  });

  it('import: preview saves nothing; confirming creates an imported skill', async () => {
    const before = (await get('/skills')).json().length;
    const archive = zipSync({
      'flaky/SKILL.md': strToU8('---\nname: imported\ntype: rubric\n---\nNo sleeps.'),
      'flaky/scripts/detect.sh': strToU8('echo'),
    });
    const preview = await post('/skills/import/preview', {
      filename: 'flaky.zip',
      content_base64: Buffer.from(archive).toString('base64'),
    });
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toEqual({
      name: 'imported',
      description: '',
      type: 'rubric',
      body: 'No sleeps.',
      ignored_files: [{ path: 'flaky/scripts/detect.sh', reason: 'executable' }],
      warnings: [],
    });
    expect((await get('/skills')).json()).toHaveLength(before);

    const saved = await post('/skills/import', {
      filename: 'flaky.zip',
      name: 'imported',
      description: 'Flag sleeps',
      type: 'rubric',
      body: 'No sleeps.',
    });
    expect(saved.statusCode).toBe(201);
    expect(saved.json()).toMatchObject({ source: 'imported_file', version: 1, enabled: true });
    const versions = (await get(`/skills/${saved.json().id}/versions`)).json();
    expect(versions[0].note).toBe('Imported from flaky.zip');
  });

  it('import: maps errors and accepts a body above the global 1 MB limit', async () => {
    const send = (filename: string, data: Uint8Array | string) =>
      post('/skills/import/preview', {
        filename,
        content_base64: Buffer.from(data).toString('base64'),
      });
    const none = await send('a.zip', zipSync({ 'a.txt': strToU8('x') }));
    expect([none.statusCode, none.json().error.code]).toEqual([400, 'skill_import_no_markdown']);
    const bad = await send('a.zip', 'nope');
    expect([bad.statusCode, bad.json().error.code]).toEqual([400, 'skill_import_invalid']);
    const big = await send('a.zip', new Uint8Array(2 * 1024 * 1024 + 1));
    expect([big.statusCode, big.json().error.code]).toEqual([400, 'skill_import_too_large']);
    const notBase64 = await post('/skills/import/preview', { filename: 'a.md', content_base64: '%%' });
    expect(notBase64.statusCode).toBe(422);
  });

  it('counts tokens', async () => {
    const res = await post('/skills/count-tokens', { text: 'hello world' });
    expect(res.statusCode).toBe(200);
    expect(res.json().tokens).toBeGreaterThan(0);
    expect((await post('/skills/count-tokens', { text: '' })).json()).toEqual({ tokens: 0 });
  });

  it('is workspace-scoped', async () => {
    const url = `/skills/${foreignSkillId}`;
    const attempts = await Promise.all([
      get(url),
      put(url, { body: 'hijack' }),
      app.inject({ method: 'DELETE', url }),
      get(`${url}/versions`),
      post(`${url}/versions/1/restore`),
      get(`${url}/stats`),
    ]);
    for (const res of attempts) {
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('skill_not_found');
    }
    const list = (await get('/skills')).json() as { id: string }[];
    expect(list.some((s) => s.id === foreignSkillId)).toBe(false);
    const [row] = await pg.handle.db.select().from(t.skills).where(eq(t.skills.id, foreignSkillId));
    expect(row!.body).toBe('secret');
  });

  it('linking checks ownership on both shapes, dedupes, and drives skill_count', async () => {
    const agentId = await createAgent('linker');
    const a = await createSkill('link-a');
    const b = await createSkill('link-b');
    const url = `/agents/${agentId}/skills`;

    const set = await post(url, { skill_ids: [b.id, a.id, b.id] });
    expect(set.statusCode).toBe(200);
    expect(set.json().map((l: { skill_id: string }) => l.skill_id)).toEqual([b.id, a.id]);

    for (const payload of [
      { skill_ids: [a.id, foreignSkillId] },
      { skill_ids: [GHOST] },
      { skill_id: foreignSkillId },
      { skill_id: GHOST },
    ]) {
      const res = await post(url, payload);
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('skill_not_found');
    }
    // A rejected request leaves the links untouched.
    expect((await get(url)).json()).toHaveLength(2);

    const reader = new DrizzleAgentSkillsReader(pg.handle.db);
    expect(await reader.linkedSkills(workspaceId, agentId)).toHaveLength(2);
    expect(await reader.linkedSkills(foreignWorkspaceId, agentId)).toEqual([]);

    const agents = (await get('/agents')).json() as { id: string; skill_count: number }[];
    expect(agents.find((x) => x.id === agentId)!.skill_count).toBe(2);
    expect(agents.every((x) => typeof x.skill_count === 'number')).toBe(true);
    expect((await get(`/agents/${agentId}`)).json().skill_count).toBe(2);
    expect((await put(`/agents/${agentId}`, { enabled: true })).json().skill_count).toBe(2);

    await app.inject({ method: 'DELETE', url: `/skills/${a.id}` });
    expect((await get(`/agents/${agentId}`)).json().skill_count).toBe(1);
  });

  it('a review run uses linked + enabled skills and feeds the stats', async () => {
    const { db } = pg.handle;
    const agentId = await createAgent('stats-agent');
    const first = await createSkill('stats-first');
    const off = await createSkill('stats-off', { enabled: false });
    const second = await createSkill('stats-second');
    await post(`/agents/${agentId}/skills`, { skill_ids: [second.id, off.id, first.id] });
    // A link to a foreign skill that predates the ownership check is ignored.
    await db.insert(t.agentSkills).values({ agentId, skillId: foreignSkillId, order: 9 });

    expect((await get(`/skills/${first.id}/stats`)).json()).toEqual({
      used_by: [{ id: agentId, name: 'stats-agent' }],
      pull_rate: null,
      accept_rate: null,
      findings_30d: 0,
      findings_by_category: [],
    });

    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'stats', fullName: 'acme/stats' })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 'T',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();

    const started = await post(`/pulls/${pr!.id}/review`, { agentId });
    expect(started.statusCode).toBe(200);
    const runId = started.json().runs[0].run_id as string;
    const runs = await waitForPrRuns(db, pr!.id, { expected: 1 });
    expect(runs[0]!.status).toBe('done');

    const snapshot = await db
      .select()
      .from(t.agentRunSkills)
      .where(eq(t.agentRunSkills.runId, runId))
      .orderBy(t.agentRunSkills.order);
    expect(snapshot.map((s) => [s.skillId, s.version, s.order])).toEqual([
      [second.id, 1, 0],
      [first.id, 1, 1],
    ]);

    // The trace is saved just after the run turns `done`.
    await expect.poll(async () => (await get(`/runs/${runId}/trace`)).statusCode).toBe(200);
    const trace = (await get(`/runs/${runId}/trace`)).json();
    expect(trace.prompt_assembly.skills).toBe(
      '### stats-second (rubric)\n> Flag stats-second\n\nBody of stats-second\n\n' +
        '### stats-first (rubric)\n> Flag stats-first\n\nBody of stats-first',
    );
    expect(trace.prompt_assembly.skills_tokens).toBeGreaterThan(0);

    // Two more runs that must not count towards findings: one done without the
    // skill (lowers the pull rate), one failed, one older than the window.
    const run = { workspaceId, agentId, prId: pr!.id };
    const [, failed, old] = await db
      .insert(t.agentRuns)
      .values([
        { ...run, status: 'done' },
        { ...run, status: 'failed' },
        { ...run, status: 'done', ranAt: new Date(Date.now() - 31 * 86_400_000) },
      ])
      .returning();
    await db.insert(t.agentRunSkills).values(
      [failed!, old!].map((r) => ({ runId: r.id, skillId: first.id, version: 1, order: 0 })),
    );

    const [review] = await db.select().from(t.reviews).where(eq(t.reviews.runId, runId));
    const rows = await db.select().from(t.findings).where(eq(t.findings.reviewId, review!.id));
    const security = rows.find((f) => f.category === 'security')!;
    expect((await post(`/findings/${security.id}/accept`)).statusCode).toBe(200);

    expect((await get(`/skills/${first.id}/stats`)).json()).toEqual({
      used_by: [{ id: agentId, name: 'stats-agent' }],
      pull_rate: 0.5,
      accept_rate: 1,
      findings_30d: 2,
      findings_by_category: [
        { category: 'bug', count: 1 },
        { category: 'security', count: 1 },
      ],
    });
    // Linked but disabled: counted against the pull rate, no findings.
    expect((await get(`/skills/${off.id}/stats`)).json()).toMatchObject({
      pull_rate: 0,
      accept_rate: null,
      findings_30d: 0,
    });
    const list = (await get('/skills')).json() as { id: string }[];
    expect(list.find((s) => s.id === first.id)).toMatchObject({
      used_by_count: 1,
      pull_rate: 0.5,
      accept_rate: 1,
    });

    // Deleting the skill cascades to its links and run snapshots.
    await app.inject({ method: 'DELETE', url: `/skills/${first.id}` });
    expect(
      await db.select().from(t.agentRunSkills).where(eq(t.agentRunSkills.skillId, first.id)),
    ).toEqual([]);
  });
});
