import type {
  AgentEstimates,
  MultiAgentRun,
  MultiAgentRunList,
} from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { NotFoundError } from '../../platform/errors.js';
import type { ReviewRepository } from './repository.js';
import {
  ESTIMATE_SAMPLE,
  buildColumn,
  buildLocations,
  deriveGroupStatus,
  duplicatesGrouped,
  groupColumns,
  toEstimate,
  totals,
} from './multi-agent-helpers.js';

/**
 * Read side of multi-agent runs. Takes narrow dependencies (no Container): the
 * review repository, the agents' `listEnabled`, and a clock.
 */
export class MultiAgentRunService {
  constructor(
    private repo: ReviewRepository,
    private agents: Pick<Container['agentsRepo'], 'listEnabled'>,
    private now: () => Date = () => new Date(),
  ) {}

  /** One multi-agent run with columns, finding groups and disagreement locations. */
  async getRun(workspaceId: string, id: string): Promise<MultiAgentRun> {
    const found = await this.repo.getMultiAgentRun(workspaceId, id);
    if (!found) throw new NotFoundError('Multi-agent run not found');
    const { run, prNumber, prTitle } = found;

    // Fixed number of queries whatever the agent count: links+runs, reviews, findings.
    const rows = await this.repo.columnsForGroup(id);
    const reviews = await this.repo.reviewsForRuns(rows.map((r) => r.link.agentRunId));
    const reviewByRun = new Map<string, (typeof reviews)[number]>();
    for (const r of reviews) {
      if (r.review.runId && !reviewByRun.has(r.review.runId)) reviewByRun.set(r.review.runId, r);
    }
    const columns = rows.map(({ link, run: agentRun }) =>
      buildColumn(link, agentRun, reviewByRun.get(link.agentRunId)),
    );

    const { groups, singles } = groupColumns(columns);
    return {
      id: run.id,
      pr_id: run.prId,
      pr_number: prNumber,
      pr_title: prTitle,
      ran_at: run.ranAt.toISOString(),
      status: deriveGroupStatus(columns.map((c) => c.status)),
      agent_count: columns.length,
      diff_only: run.diffOnly,
      ...totals(run.ranAt, columns, this.now()),
      duplicates_grouped: duplicatesGrouped(groups),
      columns,
      groups,
      conflicts: buildLocations(groups, singles, columns),
    };
  }

  /** The PR's multi-agent runs, newest first. */
  async listForPull(workspaceId: string, prId: string): Promise<MultiAgentRunList> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const items = await this.repo.listMultiAgentRunsForPull(workspaceId, prId);
    return {
      runs: items.map((i) => ({
        id: i.id,
        ran_at: i.ranAt.toISOString(),
        status: deriveGroupStatus(i.statuses),
        agent_count: i.statuses.length,
      })),
    };
  }

  /** Median duration/cost of each enabled agent's last done runs. */
  async estimates(workspaceId: string): Promise<AgentEstimates> {
    const enabled = await this.agents.listEnabled(workspaceId);
    const recent = await this.repo.recentDoneRuns(
      workspaceId,
      enabled.map((a) => a.id),
      ESTIMATE_SAMPLE,
    );
    return {
      estimates: enabled.map((a) =>
        toEstimate(
          a.id,
          recent.filter((r) => r.agentId === a.id),
        ),
      ),
    };
  }
}
