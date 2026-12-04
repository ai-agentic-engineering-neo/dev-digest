import type { AgentStats } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import type { AgentLookup, AgentStatsStore } from './ports.js';
import { buildAgentStats, statsWindow } from './domain.js';
import { RECENT_RUNS_LIMIT, TREND_RUNS_LIMIT } from './constants.js';

/** Per-agent quality aggregates for the agent editor's Stats tab (read-only). */
export class AgentStatsService {
  private readonly stats: AgentStatsStore;
  private readonly agents: AgentLookup;
  private readonly now: () => Date;

  constructor(deps: { stats: AgentStatsStore; agents: AgentLookup; now?: () => Date }) {
    this.stats = deps.stats;
    this.agents = deps.agents;
    this.now = deps.now ?? (() => new Date());
  }

  async get(workspaceId: string, agentId: string, days: number): Promise<AgentStats> {
    const agent = await this.agents.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    const window = statsWindow(this.now(), days);
    const raw = await this.stats.load(workspaceId, agentId, window, {
      trend: TREND_RUNS_LIMIT,
      recent: RECENT_RUNS_LIMIT,
    });
    return buildAgentStats(agent, window, raw);
  }
}
