import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { createPr } from './helpers/pr-fixtures.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockLLMProvider, MockEmbedder, MockGitClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;
const PATCH = '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,';

const REVIEW: Review = {
  verdict: 'comment',
  summary: 's',
  score: 80,
  findings: [
    {
      id: 'f1',
      severity: 'WARNING',
      category: 'bug',
      title: 'T',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'r',
      confidence: 0.9,
      kind: 'finding',
    },
  ],
};

d('reviews.head_sha stamp (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  /** Runs one review through the real executor and returns the stamped review (+ DTO). */
  async function reviewWith(gitDiff: string, pr: { id: string }) {
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: gitDiff }),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
      },
    });
    const agent = (
      await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: `A-${pr.id.slice(0, 8)}`, provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const [row] = await pg.handle.db.select().from(t.reviews).where(eq(t.reviews.prId, pr.id));
    const dto = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    await app.close();
    return { row: row!, dto };
  }

  const files = [{ path: 'src/config.ts', patch: PATCH }];

  it('git path stamps the SHA that was diffed (pull.head_sha), not files_head_sha', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, {
      headSha: 'head-git',
      filesHeadSha: 'files-rev',
      files,
    });
    const { row, dto } = await reviewWith(DIFF, pr);
    expect(row.headSha).toBe('head-git');
    expect(dto[0].head_sha).toBe('head-git');
  });

  it('fallback (empty git diff) stamps the files_head_sha read together with the rows', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, {
      headSha: 'head-new',
      filesHeadSha: 'files-rev',
      files,
    });
    const { row, dto } = await reviewWith('', pr);
    expect(row.headSha).toBe('files-rev');
    expect(dto[0].head_sha).toBe('files-rev');
    expect(dto[0].findings).toHaveLength(1);
  });

  it('fallback with unproven files (files_head_sha NULL) stays NULL', async () => {
    const { pr } = await createPr(pg.handle.db, workspaceId, {
      headSha: 'head-new',
      filesHeadSha: null,
      files,
    });
    const { row, dto } = await reviewWith('', pr);
    expect(row.headSha).toBeNull();
    expect(dto[0].head_sha).toBeNull();
  });
});
