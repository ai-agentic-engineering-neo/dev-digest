import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import type { ReadFileFn } from '../src/modules/conventions/service.js';
import { __setTestFileReader } from '../src/modules/conventions/service.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[conventions] Docker not available — skipping integration tests.');
}

/**
 * L2 — Conventions Extractor.
 *
 * Verifies the extraction pipeline (sample selection → one LLM call → evidence
 * verification → dedup → persist), the CRUD + bulk routes, and the Create-Skill
 * handoff into the existing SkillsService.
 */

/** A RepoIntel stub that only implements getConventionSamples — the one method
 *  this feature uses. Returning paths from a constructor-supplied array. */
function makeMockRepoIntel(samplePaths: string[]): RepoIntel {
  const notImpl = (name: string) => () => {
    throw new Error(`MockRepoIntel.${name} not implemented`);
  };
  return {
    getConventionSamples: async () => samplePaths,
    getTopFilesByRank: async () => samplePaths,
    indexRepo: notImpl('indexRepo') as never,
    refreshIndex: notImpl('refreshIndex') as never,
    getIndexState: notImpl('getIndexState') as never,
    getBlastRadius: notImpl('getBlastRadius') as never,
    getRepoMap: notImpl('getRepoMap') as never,
    getFileRank: async () => [],
    getSymbolsInFiles: async () => [],
    getCallerSignatures: async () => [],
    getUnresolvedReferences: async () => [],
    getCriticalPaths: async () => [],
  };
}

function fileReaderFrom(files: Record<string, string>): ReadFileFn {
  return async (_root, rel) => (rel in files ? (files[rel] ?? null) : null);
}

d('Conventions Extractor', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let repoId: string;
  const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

  beforeAll(async () => {
    pg = await startPg();
    const s = await seed(pg.handle.db);
    workspaceId = s.workspaceId;
    const [repo] = await pg.handle.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, 'acme/payments-api')));
    // Give the seeded repo a clonePath so the service's guard passes.
    await pg.handle.db
      .update(t.repos)
      .set({ clonePath: '/mock/clones/acme/payments-api' })
      .where(eq(t.repos.id, repo!.id));
    repoId = repo!.id;
  });

  afterAll(async () => {
    await pg?.stop();
  });

  beforeEach(async () => {
    // Fresh conventions state per test — delete everything for this repo.
    await pg.handle.db.delete(t.conventions).where(eq(t.conventions.repoId, repoId));
  });

  afterEach(() => {
    __setTestFileReader(null);
  });

  // --- extract pipeline ------------------------------------------------------

  it('exactly one LLM call, inputs include the sampled files', async () => {
    const files = {
      'src/api/users.ts': 'const user = await db.users.find(id);\nconst posts = await db.posts.findMany({ userId });\n',
    };
    const mockLlm = new MockLLMProvider('openai', {
      structuredBySchema: {
        ConventionExtraction: {
          conventions: [
            {
              rule: 'Always use async/await instead of .then() chains',
              evidence_path: 'src/api/users.ts',
              evidence_snippet: 'const user = await db.users.find(id);',
              confidence: 0.91,
            },
          ],
        },
      },
    });

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        github: new MockGitHubClient(),
        repoIntel: makeMockRepoIntel(['src/api/users.ts']),
        llm: { openai: mockLlm },
      },
    });
    __setTestFileReader(fileReaderFrom(files));

    const res = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/extract`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.candidates).toHaveLength(1);
    expect(body.candidates[0]).toMatchObject({
      rule: 'Always use async/await instead of .then() chains',
      evidence_path: 'src/api/users.ts',
      start_line: 1,
      end_line: 1,
      accepted: false,
    });
    expect(body.sampleCount).toBe(1);

    const structuredCalls = mockLlm.calls.filter((c) => c.method === 'completeStructured');
    expect(structuredCalls).toHaveLength(1);
    const prompt = JSON.stringify(structuredCalls[0]!.req);
    expect(prompt).toContain('src/api/users.ts');
    expect(prompt).toContain('const user = await db.users.find(id)');

    await app.close();
  });

  it('drops candidates whose path is not in the sample OR whose snippet is missing', async () => {
    const files = {
      'src/api/users.ts': 'const user = await db.users.find(id);\n',
    };
    const mockLlm = new MockLLMProvider('openai', {
      structuredBySchema: {
        ConventionExtraction: {
          conventions: [
            {
              rule: 'Good rule',
              evidence_path: 'src/api/users.ts',
              evidence_snippet: 'const user = await db.users.find(id);',
              confidence: 0.9,
            },
            {
              rule: 'Hallucinated path',
              evidence_path: 'src/nope/ghost.ts',
              evidence_snippet: 'anything',
              confidence: 0.8,
            },
            {
              rule: 'Snippet not in file',
              evidence_path: 'src/api/users.ts',
              evidence_snippet: 'this string is nowhere',
              confidence: 0.7,
            },
          ],
        },
      },
    });

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        github: new MockGitHubClient(),
        repoIntel: makeMockRepoIntel(['src/api/users.ts']),
        llm: { openai: mockLlm },
      },
    });
    __setTestFileReader(fileReaderFrom(files));

    const res = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/extract`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().candidates).toHaveLength(1);

    const dbRows = await pg.handle.db
      .select()
      .from(t.conventions)
      .where(eq(t.conventions.repoId, repoId));
    expect(dbRows).toHaveLength(1);
    expect(dbRows[0]!.rule).toBe('Good rule');

    await app.close();
  });

  it('re-scan does NOT duplicate an already-accepted rule (case/whitespace insensitive)', async () => {
    const files = {
      'src/api/users.ts': 'const user = await db.users.find(id);\n',
    };
    // Pre-seed one ACCEPTED row.
    const [accepted] = await pg.handle.db
      .insert(t.conventions)
      .values({
        workspaceId,
        repoId,
        rule: 'Always use async/await',
        evidencePath: 'src/api/users.ts',
        evidenceSnippet: 'const user = await db.users.find(id);',
        startLine: 1,
        endLine: 1,
        confidence: 0.9,
        accepted: true,
      })
      .returning();

    // LLM returns the same rule with wonky casing/spacing — must not create a dup.
    const mockLlm = new MockLLMProvider('openai', {
      structuredBySchema: {
        ConventionExtraction: {
          conventions: [
            {
              rule: '  ALWAYS   use async/await  ',
              evidence_path: 'src/api/users.ts',
              evidence_snippet: 'const user = await db.users.find(id);',
              confidence: 0.95,
            },
          ],
        },
      },
    });

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        github: new MockGitHubClient(),
        repoIntel: makeMockRepoIntel(['src/api/users.ts']),
        llm: { openai: mockLlm },
      },
    });
    __setTestFileReader(fileReaderFrom(files));

    const res = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/extract`,
    });
    expect(res.statusCode).toBe(200);

    const rows = await pg.handle.db
      .select()
      .from(t.conventions)
      .where(eq(t.conventions.repoId, repoId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(accepted!.id);
    expect(rows[0]!.accepted).toBe(true);

    await app.close();
  });

  it('re-scan replaces previous pending rows', async () => {
    const files = {
      'src/api/users.ts': 'const user = await db.users.find(id);\n',
    };
    // Seed 2 pending rows from a prior run.
    await pg.handle.db.insert(t.conventions).values([
      {
        workspaceId,
        repoId,
        rule: 'Prior pending A',
        evidencePath: 'src/api/users.ts',
        evidenceSnippet: 'const user = await db.users.find(id);',
        startLine: 1,
        endLine: 1,
        confidence: 0.5,
        accepted: false,
      },
      {
        workspaceId,
        repoId,
        rule: 'Prior pending B',
        evidencePath: 'src/api/users.ts',
        evidenceSnippet: 'const user = await db.users.find(id);',
        startLine: 1,
        endLine: 1,
        confidence: 0.6,
        accepted: false,
      },
    ]);

    const mockLlm = new MockLLMProvider('openai', {
      structuredBySchema: {
        ConventionExtraction: {
          conventions: [
            {
              rule: 'New rule',
              evidence_path: 'src/api/users.ts',
              evidence_snippet: 'const user = await db.users.find(id);',
              confidence: 0.9,
            },
          ],
        },
      },
    });

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        git: new MockGitClient(),
        github: new MockGitHubClient(),
        repoIntel: makeMockRepoIntel(['src/api/users.ts']),
        llm: { openai: mockLlm },
      },
    });
    __setTestFileReader(fileReaderFrom(files));

    await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });

    const rows = await pg.handle.db
      .select()
      .from(t.conventions)
      .where(eq(t.conventions.repoId, repoId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.rule).toBe('New rule');
    await app.close();
  });

  // --- CRUD / bulk / skill ---------------------------------------------------

  it('DELETE removes a convention', async () => {
    const [row] = await pg.handle.db
      .insert(t.conventions)
      .values({
        workspaceId,
        repoId,
        rule: 'Doomed',
        evidencePath: 'x',
        evidenceSnippet: 'y',
        startLine: 1,
        endLine: 1,
        confidence: 0.5,
        accepted: false,
      })
      .returning();

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
    const res = await app.inject({
      method: 'DELETE',
      url: `/repos/${repoId}/conventions/${row!.id}`,
    });
    expect(res.statusCode).toBe(204);
    const list = await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });
    expect(list.json().candidates).toHaveLength(0);
    await app.close();
  });

  it('PATCH persists rule text; skill-draft body uses the edited text', async () => {
    const [row] = await pg.handle.db
      .insert(t.conventions)
      .values({
        workspaceId,
        repoId,
        rule: 'Old text',
        evidencePath: 'src/a.ts',
        evidenceSnippet: 'x',
        startLine: 1,
        endLine: 1,
        confidence: 0.9,
        accepted: true,
      })
      .returning();

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });

    const patch = await app.inject({
      method: 'PATCH',
      url: `/repos/${repoId}/conventions/${row!.id}`,
      payload: { rule: 'New text' },
    });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().rule).toBe('New text');

    const draft = await app.inject({
      method: 'GET',
      url: `/repos/${repoId}/conventions/skill-draft`,
    });
    expect(draft.statusCode).toBe(200);
    expect(draft.json().body).toContain('New text');
    await app.close();
  });

  it('Create skill fails when name or description is empty', async () => {
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });

    const noName = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/skill`,
      payload: { name: '', description: 'desc', body: 'body' },
    });
    expect(noName.statusCode).toBe(422);

    const noDesc = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/skill`,
      payload: { name: 'name', description: '', body: 'body' },
    });
    expect(noDesc.statusCode).toBe(422);

    await app.close();
  });

  it('Create skill persists type=convention, source=extracted and body from accepted only', async () => {
    await pg.handle.db.insert(t.conventions).values([
      {
        workspaceId,
        repoId,
        rule: 'Accepted A',
        evidencePath: 'src/a.ts',
        evidenceSnippet: 'a',
        startLine: 1,
        endLine: 1,
        confidence: 0.9,
        accepted: true,
      },
      {
        workspaceId,
        repoId,
        rule: 'Accepted B',
        evidencePath: 'src/b.ts',
        evidenceSnippet: 'b',
        startLine: 1,
        endLine: 1,
        confidence: 0.9,
        accepted: true,
      },
      {
        workspaceId,
        repoId,
        rule: 'Still pending',
        evidencePath: 'src/c.ts',
        evidenceSnippet: 'c',
        startLine: 1,
        endLine: 1,
        confidence: 0.7,
        accepted: false,
      },
    ]);

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });

    const draft = (
      await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions/skill-draft` })
    ).json();
    expect(draft.body).toContain('Accepted A');
    expect(draft.body).toContain('Accepted B');
    expect(draft.body).not.toContain('Still pending');

    const res = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/skill`,
      payload: { name: 'repo-conventions', description: draft.description, body: draft.body },
    });
    expect(res.statusCode).toBe(201);
    const skill = res.json();
    expect(skill.type).toBe('convention');
    expect(skill.source).toBe('extracted');
    expect(skill.body).toContain('Accepted A');
    expect(skill.body).not.toContain('Still pending');

    const skillsRes = await app.inject({ method: 'GET', url: `/skills` });
    expect(skillsRes.statusCode).toBe(200);
    expect(skillsRes.json().some((s: { id: string }) => s.id === skill.id)).toBe(true);

    await app.close();
  });

  it('bulkUpdate acceptAll flips every pending to accepted', async () => {
    await pg.handle.db.insert(t.conventions).values([
      {
        workspaceId, repoId, rule: 'P1', evidencePath: 'x', evidenceSnippet: 'y',
        startLine: 1, endLine: 1, confidence: 0.5, accepted: false,
      },
      {
        workspaceId, repoId, rule: 'P2', evidencePath: 'x', evidenceSnippet: 'y',
        startLine: 1, endLine: 1, confidence: 0.5, accepted: false,
      },
    ]);

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
    const res = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/bulk`,
      payload: { action: 'acceptAll' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().updated).toBe(2);

    const list = (
      await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` })
    ).json();
    expect(list.candidates.every((c: { accepted: boolean }) => c.accepted)).toBe(true);
    await app.close();
  });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Swap the ConventionsService's file reader for one that reads from an in-memory
 * map. We do this by replacing the module's exported `readContainedFile` symbol
 * via a tiny wrapper on the Container: a test-only property `__conventionsReadFile`
 * the service respects when present.
 *
 * Because ConventionsService is constructed inside routes.ts and `buildApp()`
 * registers routes eagerly, we need the override to be in place at registration
 * time. We set it on the container BEFORE routes are built (buildApp also
 * accepts a pre-built container), but for brevity here we construct the service
 * directly and use the Fastify instance's own container.
 *
 * Simplest approach actually used: monkey-patch the service prototype's private
 * `readFile` at test time.
 */
async function patchConventionsReader(container: Container, readFile: ReadFileFn) {
  const svc = await import('../src/modules/conventions/service.js');
  // Install the reader on the prototype so every ConventionsService constructed
  // after this point picks it up.
  const proto = (svc.ConventionsService as unknown as {
    prototype: { readFile: ReadFileFn };
  }).prototype;
  proto.readFile = readFile;
  void container;
}
