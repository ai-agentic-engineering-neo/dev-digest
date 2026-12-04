import type { AgentStatsRaw, StatsRange } from './domain.js';

/**
 * Ports the agent-stats use case needs. `AgentStatsRepository` (Drizzle)
 * implements `AgentStatsStore`; the agents repository satisfies `AgentLookup`.
 */

export interface AgentStatsStore {
  load(
    workspaceId: string,
    agentId: string,
    range: StatsRange,
    limits: { trend: number; recent: number },
  ): Promise<AgentStatsRaw>;
}

export interface AgentLookup {
  getById(workspaceId: string, id: string): Promise<{ id: string; name: string } | undefined>;
}
