import * as t from '../../src/db/schema.js';
import { eq, inArray } from 'drizzle-orm';
import type { PgFixture } from './pg.js';

/**
 * `runReview` is fire-and-forget: the POST returns runIds immediately and each
 * agent's review is persisted in the background (the client subscribes to SSE).
 * Tests that assert on persisted reviews/findings/traces must first wait for the
 * background runs to finish. This polls `agent_runs` until every row for the PR
 * reaches a terminal status (done / failed / cancelled).
 */
const TERMINAL = new Set(['done', 'failed', 'cancelled']);

async function allTracesSaved(
  db: PgFixture['handle']['db'],
  runs: Array<typeof t.agentRuns.$inferSelect>,
): Promise<boolean> {
  const done = runs.filter((r) => r.status === 'done').map((r) => r.id);
  if (done.length === 0) return true;
  const traces = await db
    .select({ runId: t.runTraces.runId })
    .from(t.runTraces)
    .where(inArray(t.runTraces.runId, done));
  return traces.length === done.length;
}

export async function waitForPrRuns(
  db: PgFixture['handle']['db'],
  prId: string,
  opts: { expected?: number; timeoutMs?: number } = {},
): Promise<Array<typeof t.agentRuns.$inferSelect>> {
  const { expected, timeoutMs = 10_000 } = opts;
  const start = Date.now();
  for (;;) {
    const runs = await db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, prId));
    const terminal = runs.filter((r) => TERMINAL.has(r.status ?? ''));
    // With an explicit `expected`, wait until that many runs finish (ignores any
    // extra rows, e.g. a trifecta scan). Otherwise wait for all rows to settle.
    const done =
      expected != null
        ? terminal.length >= expected
        : runs.length > 0 && terminal.length === runs.length;
    // The executor flips a run to 'done' BEFORE it persists the run trace, so a
    // terminal status alone does not mean the trace is readable yet: also wait
    // until every finished run has its run_traces row (flaky under load otherwise).
    if (done && (await allTracesSaved(db, terminal))) return runs;
    if (Date.now() - start > timeoutMs) return runs;
    await new Promise((r) => setTimeout(r, 25));
  }
}
