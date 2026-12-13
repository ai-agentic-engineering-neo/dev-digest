/**
 * M5 PR Brief — the seeded brief of demo PR #483 (server AC-39).
 * TDD: fails until S7 stores `DEMO_BRIEF_483` in the seed.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { BriefResponse, PrBrief } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';
import { newSideRanges } from '../src/modules/brief/domain.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('seeded brief for demo PR #483 (Testcontainers pg)', () => {
  let pg: PgFixture;
  let prId: string;

  const rows = () => pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, prId));

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [pr] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.number, 483));
    prId = pr!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('server AC-39: seeding stores one valid brief for #483 with its head SHA; GET answers stale: false', async () => {
    const stored = await rows();
    expect(stored).toHaveLength(1);
    const brief = PrBrief.parse(stored[0]!.json);
    expect(brief.head_sha).toBe('b4e83c0f9a21');
    expect(brief.risks.length).toBeGreaterThan(0);
    expect(brief.review_focus.length).toBeGreaterThan(0);

    const llm = new MockLLMProvider('openai');
    const app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient(), llm: { openrouter: llm, openai: llm, anthropic: llm } },
    });
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(res.statusCode).toBe(200);
    const body = BriefResponse.parse(res.json());
    expect(body.stale).toBe(false);
    expect(body.brief).toEqual(brief);
    expect(llm.calls).toHaveLength(0);
    await app.close();
  });

  it('server AC-39: every focus line is inside a new-side hunk range of its #483 file, and every risk cites a #483 file', async () => {
    const brief = PrBrief.parse((await rows())[0]!.json);
    const files = await pg.handle.db.select().from(t.prFiles).where(eq(t.prFiles.prId, prId));
    const byPath = new Map(files.map((f) => [f.path, newSideRanges(f.patch)]));
    for (const item of brief.review_focus) {
      const ranges = byPath.get(item.file);
      expect(ranges, item.file).toBeDefined();
      expect(ranges!.some((r) => item.line >= r.start && item.line <= r.end), `${item.file}:${item.line}`).toBe(true);
    }
    expect(brief.review_focus[0]).toMatchObject({ file: 'src/app.ts', line: 7 });
    for (const risk of brief.risks) {
      expect(risk.file_refs.length).toBeGreaterThan(0);
      for (const ref of risk.file_refs) {
        const path = ref.replace(/:\d+(-\d+)?$/, '');
        expect(byPath.has(path), ref).toBe(true);
      }
    }
  });

  it('server AC-39: seeding again leaves an existing, different brief untouched and keeps one row', async () => {
    const other = PrBrief.parse({
      summary: 'A brief somebody generated',
      risks: [],
      review_focus: [],
      head_sha: 'b4e83c0f9a21',
      generated_at: '2026-12-07T00:00:00.000Z',
      provider: 'openai',
      model: 'gpt-4.1',
      missing: [],
      trimmed: [],
    });
    await pg.handle.db.update(t.prBrief).set({ json: other }).where(eq(t.prBrief.prId, prId));
    await seed(pg.handle.db);
    const after = await rows();
    expect(after).toHaveLength(1);
    expect(after[0]!.json).toEqual(other);
  });
});
