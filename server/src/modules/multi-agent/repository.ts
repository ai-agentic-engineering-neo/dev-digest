import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { MultiRunStore, StoredLink, StoredMultiRun } from './ports.js';

/**
 * Data access for `multi_agent_runs` and `multi_agent_run_agents`, the only
 * tables this module writes. Rows stop here.
 */
export class MultiAgentRepository implements MultiRunStore {
  constructor(private db: Db) {}

  create(input: {
    workspaceId: string;
    prId: string;
    links: StoredLink[];
  }): Promise<{ id: string; ranAt: string }> {
    return this.db.transaction(async (tx) => {
      const [parent] = await tx
        .insert(t.multiAgentRuns)
        .values({ workspaceId: input.workspaceId, prId: input.prId })
        .returning();
      if (!parent) throw new Error('multi-agent run insert returned no row');
      await tx.insert(t.multiAgentRunAgents).values(
        input.links.map((l) => ({
          multiAgentRunId: parent.id,
          position: l.position,
          runId: l.runId,
          agentId: l.agentId,
          agentName: l.agentName,
        })),
      );
      return { id: parent.id, ranAt: parent.ranAt.toISOString() };
    });
  }

  async getById(workspaceId: string, id: string): Promise<StoredMultiRun | undefined> {
    const [row] = await this.db
      .select()
      .from(t.multiAgentRuns)
      .where(and(eq(t.multiAgentRuns.id, id), eq(t.multiAgentRuns.workspaceId, workspaceId)));
    return row ? this.withLinks(row) : undefined;
  }

  async latestForPull(workspaceId: string, prId: string): Promise<StoredMultiRun | undefined> {
    const [row] = await this.db
      .select()
      .from(t.multiAgentRuns)
      .where(and(eq(t.multiAgentRuns.prId, prId), eq(t.multiAgentRuns.workspaceId, workspaceId)))
      .orderBy(desc(t.multiAgentRuns.ranAt))
      .limit(1);
    return row ? this.withLinks(row) : undefined;
  }

  private async withLinks(row: typeof t.multiAgentRuns.$inferSelect): Promise<StoredMultiRun> {
    const links = await this.db
      .select()
      .from(t.multiAgentRunAgents)
      .where(eq(t.multiAgentRunAgents.multiAgentRunId, row.id))
      .orderBy(asc(t.multiAgentRunAgents.position));
    return {
      id: row.id,
      prId: row.prId,
      ranAt: row.ranAt.toISOString(),
      links: links.map((l) => ({
        runId: l.runId,
        agentId: l.agentId,
        agentName: l.agentName,
        position: l.position,
      })),
    };
  }
}
