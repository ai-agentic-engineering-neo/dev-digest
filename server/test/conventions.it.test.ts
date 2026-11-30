import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockEmbedder, MockGitClient, MockLLMProvider, MockSecretsProvider } from '../src/adapters/mocks.js';
import type { ConventionCandidate, Review } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[conventions] Docker not available — skipping integration tests.');
}

const FILES: Record<string, string> = {
  'src/fees.ts': [
    "import { ValidationError } from './errors';",
    '',
    'export function fee(amountCents: number): number {',
    "  if (amountCents < 0) throw new ValidationError('negative amount');",
    '  return Math.round(amountCents * 0.02);',
    '}',
  ].join('\n'),
  'src/users.ts': ['export async function findUser(userId: string) {', '  return db.users.find(userId);', '}'].join('\n'),
  'tsconfig.json': '{ "compilerOptions": { "strict": true } }',
};

const EXTRACTION = {
  conventions: [
    {
      rule: 'Throw ValidationError for invalid input instead of returning null',
      category: 'Error handling',
      evidence_path: 'src/fees.ts',
      evidence_snippet: "if (amountCents < 0) throw new ValidationError('negative amount');",
      confidence: 0.9,
    },
    {
      rule: 'Keep money in integer cents',
      category: 'Money',
      evidence_path: 'src/fees.ts',
      evidence_snippet: 'export function fee(amountCents: number): number {',
      confidence: 0.8,
    },
    {
      rule: 'Name ids with an Id suffix',
      category: 'Naming',
      evidence_path: 'src/users.ts',
      evidence_snippet: 'export async function findUser(userId: string) {',
      confidence: 0.6,
    },
    {
      rule: 'Use snake_case for variables',
      category: 'Naming',
      evidence_path: 'src/users.ts',
      evidence_snippet: 'const user_name = 1;',
      confidence: 0.5,
    },
  ],
};

const DIFF = `diff --git a/src/fees.ts b/src/fees.ts
--- a/src/fees.ts
+++ b/src/fees.ts
@@ -1,2 +1,3 @@
 export const a = 1;
+export const fee = (x: number) => x * 0.02;
 export const b = 2;`;

const REVIEW: Review = { verdict: 'approve', summary: 'ok', score: 90, findings: [] };

/**
 * M3 conventions extractor, DB-backed, end to end with a mocked model:
 * extract → list → accept two, reject one → draft → create skill → link it to an
 * agent → run a review → the trace lists the new skill in `skills_used`.
 */
d('conventions (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let llm: MockLLMProvider;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    llm = new MockLLMProvider('openai', { structured: REVIEW, structuredBySchema: { ConventionExtraction: EXTRACTION } });
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        // No real keys: the M3 intent step must not call OpenRouter/GitHub with a developer's stored keys.
        secrets: new MockSecretsProvider({}),
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF, files: FILES, head: 'feedbeef' }),
        llm: { openai: llm },
      },
    });
  }

  async function makeRepo(name: string, ranked: string[]) {
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    if (ranked.length > 0) {
      await pg.handle.db.insert(t.fileRank).values(
        ranked.map((filePath, i) => ({
          repoId: repo!.id,
          filePath,
          pagerank: 1 - i / 10,
          hotness: 0,
          rank: 1 - i / 10,
          percentile: 99 - i,
        })),
      );
    }
    return repo!;
  }

  it('extract → review → skill → linked agent run shows the skill in the trace', async () => {
    const app = await makeApp();
    const repo = await makeRepo('conv-e2e', ['src/fees.ts', 'src/users.ts']);

    const empty = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/conventions` })).json();
    expect(empty).toEqual({ items: [], scanned_at: null });

    const extracted = await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` });
    expect(extracted.statusCode).toBe(200);
    const body = extracted.json();
    expect(body.stats).toEqual({ sampled_files: 2, proposed: 4, dropped_no_evidence: 1, skipped_duplicates: 0 });
    expect(body.items).toHaveLength(3);
    expect(body.scanned_at).not.toBeNull();
    const byRule = (rule: string) => body.items.find((i: ConventionCandidate) => i.rule.startsWith(rule))!;
    expect(byRule('Throw')).toMatchObject({
      status: 'pending',
      evidence_start_line: 4,
      evidence_end_line: 4,
      evidence_url: 'https://github.com/acme/conv-e2e/blob/feedbeef/src/fees.ts#L4-L4',
    });
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(1);

    const accept = (id: string, status: string) =>
      app.inject({ method: 'PATCH', url: `/conventions/${id}`, payload: { status } });
    expect((await accept(byRule('Throw').id, 'accepted')).json()).toMatchObject({ status: 'accepted', accepted: true });
    await accept(byRule('Keep money').id, 'accepted');
    await accept(byRule('Name ids').id, 'rejected');
    const edited = await app.inject({
      method: 'PATCH',
      url: `/conventions/${byRule('Keep money').id}`,
      payload: { rule: '  Keep money amounts in integer cents  ' },
    });
    expect(edited.json()).toMatchObject({ rule: 'Keep money amounts in integer cents', evidence_path: 'src/fees.ts' });
    const badPatch = await app.inject({ method: 'PATCH', url: `/conventions/${byRule('Throw').id}`, payload: {} });
    expect(badPatch.statusCode).toBe(422);

    const list = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/conventions` })).json();
    expect(list.items.map((i: ConventionCandidate) => i.status)).toEqual(['accepted', 'accepted', 'rejected']);

    const draft = (await app.inject({ method: 'GET', url: `/repos/${repo.id}/conventions/skill-draft` })).json();
    expect(draft.name).toBe('repo-conventions');
    expect(draft.body).toContain('Throw ValidationError for invalid input');
    expect(draft.body).toContain('Keep money amounts in integer cents');
    expect(draft.body).not.toContain('Name ids');
    expect(draft.convention_ids).toHaveLength(2);

    // The client cannot claim `extracted` through POST /skills.
    const forged = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name: 'forged', description: 'd', type: 'convention', body: 'b', source: 'extracted' },
    });
    expect(forged.statusCode).toBe(422);

    const created = await app.inject({
      method: 'POST',
      url: `/repos/${repo.id}/conventions/skill`,
      payload: { name: draft.name, description: draft.description, body: draft.body },
    });
    expect(created.statusCode).toBe(201);
    const skill = created.json();
    expect(skill).toMatchObject({ type: 'convention', source: 'extracted', enabled: false, evidence_files: ['src/fees.ts'] });

    const clash = await app.inject({
      method: 'POST',
      url: `/repos/${repo.id}/conventions/skill`,
      payload: { name: 'Repo-Conventions', description: 'd', body: 'b' },
    });
    expect(clash.statusCode).toBe(422);

    // Enable it (saved disabled by default), link it, run a review.
    await app.inject({ method: 'PUT', url: `/skills/${skill.id}`, payload: { enabled: true } });
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Conventions reviewer', provider: 'openai', model: 'gpt-4.1', system_prompt: 'AGENT PROMPT' },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/agents/${agent.id}/skills`, payload: { skill_ids: [skill.id] } });

    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo.id,
        number: 77,
        title: 'Add fee',
        author: 'dev',
        branch: 'feat/fee',
        base: 'main',
        headSha: 'abc123',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'src/fees.ts',
      additions: 1,
      deletions: 0,
      patch: '@@ -1,2 +1,3 @@\n export const a = 1;\n+export const fee = (x: number) => x * 0.02;\n export const b = 2;',
    });

    const res = await app.inject({ method: 'POST', url: `/pulls/${pr!.id}/review`, payload: { agentId: agent.id } });
    expect(res.statusCode).toBe(200);
    const runId = res.json().runs[0].run_id;
    await waitForPrRuns(pg.handle.db, pr!.id, { expected: 1 });
    const [run] = await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.id, runId));
    expect(run!.status).toBe('done');

    const trace = (await app.inject({ method: 'GET', url: `/runs/${runId}/trace` })).json();
    expect(trace.prompt_assembly.skills_used.map((s: { name: string }) => s.name)).toEqual(['repo-conventions']);
    expect(trace.prompt_assembly.skills).toContain('Keep money amounts in integer cents');
    await app.close();
  });

  it('re-scan keeps decisions and does not duplicate accepted conventions', async () => {
    const app = await makeApp();
    const repo = await makeRepo('conv-rescan', ['src/fees.ts', 'src/users.ts']);
    const first = (await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` })).json();
    const [a, r] = first.items as ConventionCandidate[];
    await app.inject({ method: 'PATCH', url: `/conventions/${a!.id}`, payload: { status: 'accepted' } });
    await app.inject({ method: 'PATCH', url: `/conventions/${r!.id}`, payload: { status: 'rejected' } });

    const second = (await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` })).json();
    expect(second.stats.skipped_duplicates).toBe(2);
    expect(second.items).toHaveLength(3);
    expect(second.items.filter((i: ConventionCandidate) => i.rule === a!.rule)).toHaveLength(1);
    expect(second.items.find((i: ConventionCandidate) => i.id === a!.id).status).toBe('accepted');
    expect(second.items.find((i: ConventionCandidate) => i.id === r!.id).status).toBe('rejected');
    await app.close();
  });

  it('errors: not indexed → 422, unknown repo → 404, other workspace candidate → 404', async () => {
    const app = await makeApp();
    const repo = await makeRepo('conv-unindexed', []);
    const res = await app.inject({ method: 'POST', url: `/repos/${repo.id}/conventions/extract` });
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toMatchObject({ code: 'repo_not_indexed', message: 'Index the repository first' });
    expect(llm.calls).toHaveLength(0);

    const missing = await app.inject({ method: 'GET', url: '/repos/00000000-0000-0000-0000-000000000000/conventions' });
    expect(missing.statusCode).toBe(404);
    const draft = await app.inject({ method: 'GET', url: `/repos/${repo.id}/conventions/skill-draft` });
    expect(draft.statusCode).toBe(422);
    expect(draft.json().error.code).toBe('no_accepted_conventions');
    const patch = await app.inject({
      method: 'PATCH',
      url: '/conventions/00000000-0000-0000-0000-000000000000',
      payload: { status: 'accepted' },
    });
    expect(patch.statusCode).toBe(404);

    // The DB enforces the status values.
    await expect(
      pg.handle.db.insert(t.conventions).values({ workspaceId, repoId: repo.id, rule: 'x', status: 'bogus' as 'pending' }),
    ).rejects.toThrow();
    await app.close();
  });
});
