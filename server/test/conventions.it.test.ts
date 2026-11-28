import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import type {
  BlastResult,
  FileRankRow,
  IndexResult,
  IndexState,
  RefRow,
  RepoMapResult,
  SignatureRow,
  SymbolRow,
} from '../src/modules/repo-intel/types.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[conventions] Docker not available — skipping integration tests.');
}

/** Minimal RepoIntel stub: only `getConventionSamples` is exercised by this module. */
class StubRepoIntel implements RepoIntel {
  constructor(private rankedPaths: string[] = []) {}
  async indexRepo(): Promise<IndexResult> {
    throw new Error('not implemented');
  }
  async refreshIndex(): Promise<IndexResult> {
    throw new Error('not implemented');
  }
  async getIndexState(): Promise<IndexState> {
    throw new Error('not implemented');
  }
  async getBlastRadius(): Promise<BlastResult> {
    return { changedSymbols: [], callers: [], impactedEndpoints: [] };
  }
  async getRepoMap(): Promise<RepoMapResult> {
    return { text: '', tokens: 0, cached: false };
  }
  async getFileRank(): Promise<FileRankRow[]> {
    return [];
  }
  async getSymbolsInFiles(): Promise<SymbolRow[]> {
    return [];
  }
  async getCallerSignatures(): Promise<SignatureRow[]> {
    return [];
  }
  async getUnresolvedReferences(): Promise<RefRow[]> {
    return [];
  }
  async getConventionSamples(): Promise<string[]> {
    return this.rankedPaths;
  }
  async getTopFilesByRank(): Promise<string[]> {
    return [];
  }
  async getCriticalPaths(): Promise<string[][]> {
    return [];
  }
}

const SOURCE_FILE = `export function createUser(input: UserInput): User {
  if (!input.email) {
    throw new ValidationError('email is required');
  }
  return { id: randomId(), email: input.email, name: input.name };
}

export function deleteUser(id: string): void {
  if (!id) {
    throw new ValidationError('id is required');
  }
  repo.remove(id);
}
`;

d('conventions module (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let cloneRoot: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;

    cloneRoot = await mkdtemp(join(tmpdir(), 'devdigest-conventions-'));
    await mkdir(join(cloneRoot, 'src'), { recursive: true });
    await writeFile(join(cloneRoot, 'src', 'users.ts'), SOURCE_FILE, 'utf8');
    await writeFile(join(cloneRoot, 'tsconfig.json'), '{"compilerOptions": {"strict": true}}', 'utf8');
  });
  afterAll(async () => {
    await pg?.stop();
    if (cloneRoot) await rm(cloneRoot, { recursive: true, force: true });
  });

  async function createRepo(ws: string, clonePath: string | null, fullName = 'acme/widgets') {
    const [row] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name: fullName.split('/')[1]!, fullName, clonePath })
      .returning();
    return row!.id;
  }

  function makeApp(llm: MockLLMProvider, rankedPaths: string[] = ['src/users.ts']) {
    return buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        llm: { openai: llm },
        repoIntel: new StubRepoIntel(rankedPaths),
      },
    });
  }

  type App = Awaited<ReturnType<typeof makeApp>>;

  const VALID_SNIPPET = `  if (!input.email) {
    throw new ValidationError('email is required');
  }`;

  function fixture(extra: Record<string, unknown>[] = []) {
    return {
      ConventionExtraction: {
        candidates: [
          {
            category: 'error-handling',
            rule: 'Validate required fields and throw ValidationError',
            evidence_path: 'src/users.ts',
            evidence_snippet: VALID_SNIPPET,
            confidence: 0.9,
          },
          {
            category: 'error-handling',
            rule: 'Fabricated rule not actually in the file',
            evidence_path: 'src/users.ts',
            evidence_snippet: 'this text does not appear anywhere in the sampled file content',
            confidence: 0.8,
          },
          {
            category: 'naming',
            rule: 'Rule citing a file never sampled',
            evidence_path: 'src/not-sampled.ts',
            evidence_snippet: 'export function foo() {}',
            confidence: 0.7,
          },
          ...extra,
        ],
      },
    };
  }

  it('extract: only the verified candidate is stored, with real evidence lines', async () => {
    const repoId = await createRepo(workspaceId, cloneRoot, 'acme/widgets-1');
    const llm = new MockLLMProvider('openai', { structuredBySchema: fixture() });
    const app = await makeApp(llm);

    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.scan).toBeTruthy();
    expect(body.candidates).toHaveLength(1);
    const [c] = body.candidates;
    expect(c.rule).toBe('Validate required fields and throw ValidationError');
    expect(c.status).toBe('pending');
    expect(c.evidence_path).toBe('src/users.ts');
    // VALID_SNIPPET starts at line 2 ("  if (!input.email) {") of SOURCE_FILE.
    expect(c.evidence_start_line).toBe(2);
    expect(c.evidence_end_line).toBe(4);
    expect(c.evidence_snippet).toContain("throw new ValidationError('email is required')");

    await app.close();
  });

  it('GET /repos/:id/conventions returns the latest scan + candidates', async () => {
    const repoId = await createRepo(workspaceId, cloneRoot, 'acme/widgets-2');
    const llm = new MockLLMProvider('openai', { structuredBySchema: fixture() });
    const app = await makeApp(llm);

    await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    const res = await app.inject({ method: 'GET', url: `/repos/${repoId}/conventions` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.scan).toBeTruthy();
    expect(body.candidates).toHaveLength(1);

    await app.close();
  });

  it('PATCH .../conventions/:id edits rule and/or status; bulk PATCH updates many', async () => {
    const repoId = await createRepo(workspaceId, cloneRoot, 'acme/widgets-3');
    const llm = new MockLLMProvider(
      'openai',
      {
        structuredBySchema: fixture([
          {
            category: 'naming',
            rule: 'Second verified rule',
            evidence_path: 'tsconfig.json',
            evidence_snippet: '{"compilerOptions": {"strict": true}}',
            confidence: 0.6,
          },
        ]),
      },
    );
    const app = await makeApp(llm);

    const extractRes = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/extract`,
    });
    const candidates = extractRes.json().candidates as { id: string }[];
    expect(candidates).toHaveLength(2);

    const patchOne = await app.inject({
      method: 'PATCH',
      url: `/repos/${repoId}/conventions/${candidates[0]!.id}`,
      payload: { rule: 'Edited rule text', status: 'accepted' },
    });
    expect(patchOne.statusCode).toBe(200);
    expect(patchOne.json().rule).toBe('Edited rule text');
    expect(patchOne.json().status).toBe('accepted');

    const bulk = await app.inject({
      method: 'PATCH',
      url: `/repos/${repoId}/conventions`,
      payload: { ids: candidates.map((c) => c.id), status: 'rejected' },
    });
    expect(bulk.statusCode).toBe(200);
    const statuses = bulk.json().candidates.map((c: { id: string; status: string }) => c.status);
    // The first candidate was already 'accepted' then bulk-set to 'rejected' too —
    // both ids were included in the bulk PATCH, so both should now be 'rejected'.
    expect(statuses.every((s: string) => s === 'rejected')).toBe(true);

    await app.close();
  });

  it('re-scan: accepted candidate survives unchanged; pending one is replaced', async () => {
    const repoId = await createRepo(workspaceId, cloneRoot, 'acme/widgets-4');
    const llm = new MockLLMProvider('openai', { structuredBySchema: fixture() });
    const app = await makeApp(llm);

    const first = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    const firstCandidate = first.json().candidates[0];

    await app.inject({
      method: 'PATCH',
      url: `/repos/${repoId}/conventions/${firstCandidate.id}`,
      payload: { status: 'accepted' },
    });

    // Second scan: a different fixture (new pending rule) + the same accepted rule
    // restated (must be suppressed, not duplicated).
    const llm2 = new MockLLMProvider(
      'openai',
      {
        structuredBySchema: {
          ConventionExtraction: {
            candidates: [
              {
                category: 'error-handling',
                rule: firstCandidate.rule,
                evidence_path: 'src/users.ts',
                evidence_snippet: VALID_SNIPPET,
                confidence: 0.9,
              },
              {
                category: 'naming',
                rule: 'A brand new pending rule',
                evidence_path: 'tsconfig.json',
                evidence_snippet: '{"compilerOptions": {"strict": true}}',
                confidence: 0.5,
              },
            ],
          },
        },
      },
    );
    const app2 = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { llm: { openai: llm2 }, repoIntel: new StubRepoIntel(['src/users.ts']) },
    });

    const second = await app2.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/extract`,
    });
    const candidates = second.json().candidates as { id: string; rule: string; status: string }[];

    // Accepted candidate from the first scan is still present, unchanged, by id.
    const accepted = candidates.find((c) => c.id === firstCandidate.id);
    expect(accepted).toBeTruthy();
    expect(accepted!.status).toBe('accepted');
    expect(accepted!.rule).toBe(firstCandidate.rule);

    // Only ONE row for that rule (the re-scan's restatement was suppressed, not duplicated).
    expect(candidates.filter((c) => c.rule === firstCandidate.rule)).toHaveLength(1);

    // The new pending rule from the second scan is present.
    expect(candidates.some((c) => c.rule === 'A brand new pending rule')).toBe(true);

    await app.close();
    await app2.close();
  });

  it('a feature-model override in Settings reaches llm.calls[0].req.model', async () => {
    const repoId = await createRepo(workspaceId, cloneRoot, 'acme/widgets-5');
    const llm = new MockLLMProvider('openai', { structuredBySchema: fixture() });
    const app = await makeApp(llm);

    const put = await app.inject({
      method: 'PUT',
      url: '/settings',
      payload: { feature_models: { conventions: { provider: 'openai', model: 'gpt-override-9000' } } },
    });
    expect(put.statusCode).toBe(200);

    await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(llm.calls).toHaveLength(1);
    expect(llm.calls[0]!.req).toMatchObject({ model: 'gpt-override-9000' });

    await app.close();
  });

  it('a repo from a foreign workspace 404s on every route', async () => {
    const [otherWs] = await pg.handle.db
      .insert(t.workspaces)
      .values({ name: 'other-workspace' })
      .returning();
    const foreignRepoId = await createRepo(otherWs!.id, cloneRoot, 'other/foreign-repo');

    const llm = new MockLLMProvider('openai', { structuredBySchema: fixture() });
    const app = await makeApp(llm);

    const extractRes = await app.inject({
      method: 'POST',
      url: `/repos/${foreignRepoId}/conventions/extract`,
    });
    expect(extractRes.statusCode).toBe(404);

    const getRes = await app.inject({ method: 'GET', url: `/repos/${foreignRepoId}/conventions` });
    expect(getRes.statusCode).toBe(404);

    const someId = '00000000-0000-0000-0000-000000000000';
    const patchOneRes = await app.inject({
      method: 'PATCH',
      url: `/repos/${foreignRepoId}/conventions/${someId}`,
      payload: { status: 'accepted' },
    });
    expect(patchOneRes.statusCode).toBe(404);

    const bulkRes = await app.inject({
      method: 'PATCH',
      url: `/repos/${foreignRepoId}/conventions`,
      payload: { ids: [someId], status: 'accepted' },
    });
    expect(bulkRes.statusCode).toBe(404);

    await app.close();
  });

  it('a repo with clone_path = null returns 422 no_clone', async () => {
    const repoId = await createRepo(workspaceId, null, 'acme/widgets-6');
    const llm = new MockLLMProvider('openai', { structuredBySchema: fixture() });
    const app = await makeApp(llm);

    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.details).toMatchObject({ code: 'no_clone' });

    await app.close();
  });

  it('POST /skills with source + evidence_files round-trips through GET /skills/:id', async () => {
    const llm = new MockLLMProvider('openai', { structuredBySchema: fixture() });
    const app = await makeApp(llm);

    const create = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: {
        name: 'extracted-skill-naming',
        description: 'Naming conventions extracted from the repo.',
        type: 'rubric',
        body: '# Naming\nUse camelCase for variables.',
        source: 'extracted',
        evidence_files: ['src/users.ts', 'tsconfig.json'],
      },
    });
    expect(create.statusCode).toBe(201);
    const skillId = create.json().id;

    const get = await app.inject({ method: 'GET', url: `/skills/${skillId}` });
    expect(get.statusCode).toBe(200);
    const body = get.json();
    expect(body.source).toBe('extracted');
    expect(body.evidence_files).toEqual(['src/users.ts', 'tsconfig.json']);

    await app.close();
  });
});
