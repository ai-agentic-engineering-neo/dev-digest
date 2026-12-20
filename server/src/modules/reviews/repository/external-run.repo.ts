import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';

/** One review that ran outside the studio (a CI run), recorded in `agent_runs`. */
export interface ExternalRunInsert {
  workspaceId: string;
  agentId: string | null;
  ranAt: Date;
  durationMs: number | null;
  costUsd: number | null;
  findingsCount: number | null;
  blockers: number | null;
  status: 'done' | 'failed';
  error: string | null;
}

/** Insert the `agent_runs` row of a CI run: `source = 'ci'`, no pull request, no provider. */
export async function insertExternalRun(db: Db, v: ExternalRunInsert): Promise<{ id: string }> {
  const [row] = await db
    .insert(t.agentRuns)
    .values({
      workspaceId: v.workspaceId,
      agentId: v.agentId,
      prId: null,
      ranAt: v.ranAt,
      provider: null,
      model: null,
      durationMs: v.durationMs,
      costUsd: v.costUsd,
      findingsCount: v.findingsCount,
      blockers: v.blockers,
      status: v.status,
      error: v.error,
      source: 'ci',
    })
    .returning({ id: t.agentRuns.id });
  if (!row) throw new Error('insertExternalRun returned no row');
  return row;
}
