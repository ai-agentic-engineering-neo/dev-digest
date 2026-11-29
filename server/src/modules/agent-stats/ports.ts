import type { AgentRunSummary } from '@devdigest/shared';
import type { CategoryCount, RunRow, SeverityDayCount, TracedRun } from './domain.js';

/** Application ring: what the Stats use case needs from storage, in domain types. All queries are workspace-scoped. */
export interface AgentStatsRepository {
  findAgent(workspaceId: string, agentId: string): Promise<{ id: string; name: string } | null>;
  /** The agent's runs with `ran_at >= since`. */
  runsSince(workspaceId: string, agentId: string, since: Date): Promise<RunRow[]>;
  /** Decided findings of the agent's runs since `since`. */
  findingOutcomes(workspaceId: string, agentId: string, since: Date): Promise<{ accepted: number; dismissed: number }>;
  findingsByCategory(workspaceId: string, agentId: string, since: Date): Promise<CategoryCount[]>;
  /** Findings per UTC day (of the run) and severity. */
  findingsBySeverityDay(workspaceId: string, agentId: string, since: Date): Promise<SeverityDayCount[]>;
  /** Runs since `since` whose trace has `prompt_assembly.skills_used`. */
  tracedSkillsSince(workspaceId: string, agentId: string, since: Date): Promise<TracedRun[]>;
  /** The agent's newest runs, any date. */
  recentRuns(workspaceId: string, agentId: string, limit: number): Promise<AgentRunSummary[]>;
}

/** The current time; injected so windows are deterministic in tests. */
export type Clock = () => Date;
