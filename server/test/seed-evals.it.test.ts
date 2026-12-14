import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { SEED_EVAL_CASES } from '../src/db/seed-evals.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

d('seed: curated eval cases (AC-66)', () => {
  let pg: PgFixture;
  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    await seed(pg.handle.db); // second run must not duplicate or re-bump
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('creates the confirmed Security Reviewer cases once and sets the dataset version', async () => {
    const db = pg.handle.db;
    const [agent] = await db.select().from(t.agents).where(eq(t.agents.name, 'Security Reviewer'));
    const cases = await db.select().from(t.evalCases).where(eq(t.evalCases.agentId, agent!.id));
    // Every curated case exists exactly once, confirmed.
    expect(cases).toHaveLength(SEED_EVAL_CASES.length);
    expect(cases.every((c) => c.status === 'confirmed')).toBe(true);
    // Version is 1 after two seed runs (idempotent).
    const [ds] = await db.select().from(t.evalDatasets).where(eq(t.evalDatasets.agentId, agent!.id));
    expect(ds?.version).toBe(1);
  });
});
