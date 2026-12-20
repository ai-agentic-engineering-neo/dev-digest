import type {
  AgentColumn,
  AgentEstimate,
  MultiAgentRun,
  MultiAgentRunStarted,
} from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { ESTIMATE_HISTORY_LIMIT } from './constants.js';
import { columnStatus, distinctIds, estimateFor, groupFindings, totalCost, totalDuration } from './domain.js';
import type {
  AgentDirectory,
  EstimateReader,
  Logger,
  MultiRunStore,
  PullLookup,
  RunReader,
  RunStarter,
  StoredMultiRun,
} from './ports.js';

export class MultiAgentService {
  constructor(
    private deps: {
      store: MultiRunStore;
      startRuns: RunStarter;
      runs: RunReader;
      estimates: EstimateReader;
      agents: AgentDirectory;
      pulls: PullLookup;
    },
  ) {}

  /** Start one run per distinct agent, then record the launch. Disabled agents run too. */
  async launch(
    workspaceId: string,
    prId: string,
    agentIds: string[],
    log?: Logger,
  ): Promise<MultiAgentRunStarted> {
    const pull = await this.deps.pulls.getById(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const ids = distinctIds(agentIds);
    const all = await this.deps.agents.list(workspaceId);
    const byId = new Map(all.map((a) => [a.id, a]));
    const chosen = ids.map((id) => byId.get(id));
    if (chosen.some((a) => !a)) throw new NotFoundError('Agent not found');

    const { runs } = await this.deps.startRuns(workspaceId, prId, chosen as NonNullable<(typeof chosen)[number]>[], log);
    const created = await this.deps.store.create({
      workspaceId,
      prId,
      links: ids.map((agentId, position) => {
        const run = runs.find((r) => r.agent_id === agentId);
        if (!run) throw new Error(`no run started for agent ${agentId}`);
        return { runId: run.run_id, agentId, agentName: run.agent_name, position };
      }),
    });
    return { multi_agent_run_id: created.id, runs };
  }

  async read(workspaceId: string, id: string): Promise<MultiAgentRun> {
    const stored = await this.deps.store.getById(workspaceId, id);
    if (!stored) throw new NotFoundError('Multi-agent run not found');
    return this.assemble(workspaceId, stored);
  }

  async readLatest(workspaceId: string, prId: string): Promise<MultiAgentRun> {
    const pull = await this.deps.pulls.getById(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const stored = await this.deps.store.latestForPull(workspaceId, prId);
    if (!stored) throw new NotFoundError('No multi-agent run for this pull request');
    return this.assemble(workspaceId, stored);
  }

  /** Expected duration and cost per agent from past runs. No model call. */
  async estimates(workspaceId: string, prId: string, agentIds: string[]): Promise<AgentEstimate[]> {
    const pull = await this.deps.pulls.getById(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const all = await this.deps.agents.list(workspaceId);
    const byId = new Map(all.map((a) => [a.id, a]));
    const chosen = distinctIds(agentIds).flatMap((id) => {
      const a = byId.get(id);
      return a ? [a] : [];
    });

    const summaries = await this.deps.estimates.latestReviewSummaries(
      workspaceId,
      prId,
      chosen.map((a) => a.id),
    );
    const summaryOf = new Map(summaries.map((s) => [s.agentId, s.summary]));

    return Promise.all(
      chosen.map(async (agent) => {
        const past = await this.deps.estimates.estimateRunsForAgent(
          workspaceId,
          agent.id,
          agent.model,
          prId,
          ESTIMATE_HISTORY_LIMIT,
        );
        const e = estimateFor(past, { prId, model: agent.model });
        return { agent_id: agent.id, ...e, last_summary: summaryOf.get(agent.id) ?? null };
      }),
    );
  }

  private async assemble(workspaceId: string, stored: StoredMultiRun): Promise<MultiAgentRun> {
    const pull = await this.deps.pulls.getById(workspaceId, stored.prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const [runs, reviews] = await Promise.all([
      this.deps.runs.listRunsForPull(workspaceId, stored.prId),
      this.deps.runs.reviewsForPull(stored.prId),
    ]);

    const columns: AgentColumn[] = stored.links.map((link) => {
      const run = runs.find((r) => r.run_id === link.runId);
      const review = reviews.find((r) => r.run_id === link.runId && r.kind === 'review');
      const status = columnStatus(run, review !== undefined);
      const kept = status === 'done' ? review : undefined;
      return {
        run_id: link.runId,
        agent_id: link.agentId,
        agent_name: link.agentName,
        provider: run?.provider ?? null,
        model: run?.model ?? null,
        status,
        error: run?.error ?? null,
        verdict: kept?.verdict ?? null,
        score: kept?.score ?? null,
        summary: kept?.summary ?? null,
        duration_ms: run?.duration_ms ?? null,
        cost_usd: run?.cost_usd ?? null,
        findings: kept?.findings ?? [],
      };
    });

    return {
      id: stored.id,
      pr_id: stored.prId,
      pr_number: pull.number,
      pr_title: pull.title,
      ran_at: stored.ranAt,
      agent_count: columns.length,
      total_duration_ms: totalDuration(columns),
      total_cost_usd: totalCost(columns),
      columns,
      groups: groupFindings(columns),
    };
  }
}
