import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import { validateCase } from '../src/modules/eval/domain.js';
import { EvalExpectations } from '@devdigest/shared';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[eval-seed] Docker not available — skipping integration tests.');
}

d('eval seed', () => {
  let pg: PgFixture;

  beforeAll(async () => {
    pg = await startPg();
  });
  afterAll(async () => {
    await pg?.stop();
  });

  it('AC-48: seeds at least 8 valid active cases for the Security Reviewer, and a second seed adds none', async () => {
    const { db } = pg.handle;
    const { workspaceId } = await seed(db);
    const [agent] = await db
      .select({ id: t.agents.id })
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, 'Security Reviewer')));
    const load = () => db.select().from(t.evalCases).where(eq(t.evalCases.ownerId, agent!.id));
    const first = await load();
    expect(first.length).toBeGreaterThanOrEqual(8);
    expect(first.every((c) => c.status === 'active' && c.version === 1)).toBe(true);
    expect(first.filter((c) => c.kind === 'must_find').length).toBeGreaterThanOrEqual(5);
    expect(first.filter((c) => c.kind === 'must_not_flag').length).toBeGreaterThanOrEqual(3);
    for (const c of first) {
      const expected = EvalExpectations.parse(c.expectedOutput);
      expect(validateCase({ input_diff: c.inputDiff ?? '', expected_output: expected }, parseUnifiedDiff)).toBeNull();
    }

    await seed(db);
    expect(await load()).toHaveLength(first.length);
  });
});
