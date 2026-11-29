import type { AgentStats } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { RECENT_RUNS } from './constants.js';
import { statsWindow, toStats, weekStarts } from './domain.js';
import type { AgentStatsRepository, Clock } from './ports.js';

/** Narrow dependencies: only what the use case calls. Built in module.ts. */
export interface AgentStatsServiceDeps {
  repo: AgentStatsRepository;
  clock: Clock;
}

/** Application ring: the agent Stats tab. Reads only; nothing is recorded. */
export class AgentStatsService {
  constructor(private readonly deps: AgentStatsServiceDeps) {}

  async get(workspaceId: string, agentId: string): Promise<AgentStats> {
    const { repo } = this.deps;
    const agent = await repo.findAgent(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');

    const now = this.deps.clock();
    const window = statsWindow(now);
    const firstWeek = new Date(`${weekStarts(now)[0]}T00:00:00Z`);

    const [runs, outcomes, categories, severityByDay, traced, recentRuns] = await Promise.all([
      repo.runsSince(workspaceId, agentId, window.previousStart),
      repo.findingOutcomes(workspaceId, agentId, window.start),
      repo.findingsByCategory(workspaceId, agentId, window.start),
      repo.findingsBySeverityDay(workspaceId, agentId, firstWeek),
      repo.tracedSkillsSince(workspaceId, agentId, window.start),
      repo.recentRuns(workspaceId, agentId, RECENT_RUNS),
    ]);

    return toStats({ agentId, now, runs, outcomes, categories, severityByDay, traced, recentRuns });
  }
}
