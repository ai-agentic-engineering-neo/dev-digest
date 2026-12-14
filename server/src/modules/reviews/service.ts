import type { Container } from '../../platform/container.js';
import type {
  FindingActionKind,
  ReviewRunTarget,
  RunDetail,
  RunEventKind,
  RunTrace,
  SmartDiff,
} from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { AgentRow } from '../../db/rows.js';
import { ReviewRepository } from './repository.js';
import { type ReviewDto, type ReviewDtoFinding } from './helpers.js';
import { ReviewRunExecutor, type Logger } from './run-executor.js';
import { actOnFinding as actOnFindingImpl } from './findings.js';
import { pickRunnable, reviewToDto, dedupeIds } from './helpers.js';
import { buildSmartDiff, currentOpenFindings } from './smart-diff/index.js';

// Re-export DTO types + converters for backward-compatible imports from
// './service.js' (these previously lived here; logic now in ./helpers.ts).
export { findingRowToDto, reviewToDto } from './helpers.js';
export type { ReviewDto, ReviewDtoFinding } from './helpers.js';

/**
 * Review service (the core). Orchestrates:
 *   diff → assemblePrompt(system + repo-map + diff)
 *        → llm.completeStructured({ schema: Review }) (single-pass)
 *        → groundFindings(...) (citation gate — drops findings off the diff)
 *        → persist reviews + kept findings (+ grounding summary)
 *   while streaming RunEvents over container.runBus, and on completion writing
 *   the whole log as ONE RunTrace doc + an agent_runs row.
 *
 * Also: the finding accept/dismiss actions. The bulky run execution lives in
 * run-executor; this class keeps the public method surface.
 */
export class ReviewService {
  private repo: ReviewRepository;
  private agents: Container['agentsRepo'];
  private executor: ReviewRunExecutor;

  constructor(private container: Container) {
    this.repo = new ReviewRepository(container.db);
    this.agents = container.agentsRepo;
    this.executor = new ReviewRunExecutor(container, this.repo, this.agents);
  }

  // ===========================================================================
  // Run a review for one or all enabled agents on a PR.
  // ===========================================================================

  /**
   * Resolve which agents to run. `all` → all enabled agents; else a single agent,
   * which must be enabled (409 `agent_disabled`).
   */
  async resolveTargets(
    workspaceId: string,
    opts: { agentId?: string; all?: boolean; agentIds?: string[] },
  ): Promise<AgentRow[]> {
    if (opts.agentIds) {
      // Every check happens before any write; repeated ids count once.
      const agents: AgentRow[] = [];
      for (const id of dedupeIds(opts.agentIds)) {
        const agent = await this.agents.getById(workspaceId, id);
        if (!agent) throw new NotFoundError('Agent not found');
        agents.push(agent);
      }
      for (const agent of agents) this.assertEnabled(agent);
      return agents;
    }
    if (opts.all) return this.agents.listEnabled(workspaceId);
    if (opts.agentId) {
      const agent = await this.agents.getById(workspaceId, opts.agentId);
      if (!agent) throw new NotFoundError('Agent not found');
      this.assertEnabled(agent);
      return [agent];
    }
    throw new AppError('invalid_run_request', 'Provide agentId, agentIds or all:true', 400);
  }

  private assertEnabled(agent: AgentRow): void {
    if (!agent.enabled) {
      throw new AppError(
        'agent_disabled',
        `Agent "${agent.name}" is disabled. Enable it or pick another agent.`,
        409,
      );
    }
  }

  /** True when the repository was not (fully) indexed: reviews use the diff only. */
  private async isDiffOnly(repoId: string): Promise<boolean> {
    if (!this.container.config.repoIntelEnabled) return true;
    try {
      const state = await this.container.repoIntel.getIndexState(repoId);
      return state.status === 'degraded' || state.status === 'failed';
    } catch {
      return true;
    }
  }

  /** Delete a whole review run (one agent's pass) + its findings (cascade). */
  async deleteReview(workspaceId: string, reviewId: string): Promise<boolean> {
    return this.repo.deleteReview(workspaceId, reviewId);
  }

  /** In-flight runs for a PR (server-side source of truth, survives reload). */
  async activeRuns(workspaceId: string, prId: string) {
    return this.repo.activeRunsForPull(workspaceId, prId);
  }

  /** All runs for a PR (any status), newest first — the run history (incl. failures). */
  async listRuns(workspaceId: string, prId: string) {
    return this.repo.listRunsForPull(workspaceId, prId);
  }

  /** Delete one run from the history (+ its trace). */
  async deleteRun(workspaceId: string, runId: string): Promise<boolean> {
    return this.repo.deleteAgentRun(workspaceId, runId);
  }

  /**
   * Cancel an in-flight run. Signals a live runner to stop at its next
   * checkpoint AND marks the DB row cancelled + completes the bus immediately —
   * so cancel also works for ORPHANED runs (whose background process died on a
   * server restart) where signalling alone would do nothing.
   */
  async cancelRun(workspaceId: string, runId: string): Promise<void> {
    await this.assertRunInWorkspace(workspaceId, runId);
    this.publish(runId, 'info', 'Cancellation requested — stopping…');
    this.container.runBus.cancel(runId);
    await this.repo.cancelRunIfRunning(runId);
    this.container.runBus.complete(runId);
  }

  /** Reap runs left 'running' by a previous (now-dead) process. Called on boot. */
  async reapStaleRuns(): Promise<number> {
    return this.repo.reapStaleRunningRuns();
  }

  /**
   * Run a review for each target agent. Each agent gets its own runId
   * (= agent_runs.id) created up-front so the SSE route can be subscribed
   * before/while the run progresses. A partial failure in one agent does not
   * abort the others. An agent already running on the PR is not started again:
   * its entry carries the existing run id with `reused: true`.
   */
  async runReview(
    workspaceId: string,
    prId: string,
    targets: AgentRow[],
    opts: { group: boolean },
    logger?: Logger,
  ): Promise<{ runs: ReviewRunTarget[]; reviews: ReviewDto[]; multi_agent_run_id: string | null }> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const repo = await this.repo.getRepo(pull.repoId);
    if (!repo) throw new NotFoundError('Repo not found');

    // Create the agent_run rows up front so a runId is available IMMEDIATELY —
    // the client persists these in global state and subscribes to the SSE
    // stream. The actual (slow) review runs in the background below. A group
    // (multi-agent run + its rows + links) is written in ONE transaction.
    const running = await this.repo.activeRunsForPull(workspaceId, prId);
    const diffOnly = opts.group ? await this.isDiffOnly(pull.repoId) : false;
    const { runs, jobs, multiAgentRunId } = await this.repo.withTransaction(async (tx) => {
      const runs: ReviewRunTarget[] = [];
      const jobs: { agent: AgentRow; runId: string }[] = [];
      for (const { agent, runningRunId } of pickRunnable(targets, running)) {
        const runId =
          runningRunId ??
          (await tx.createAgentRun({
            workspaceId,
            agentId: agent.id,
            prId,
            provider: agent.provider,
            model: agent.model,
          }));
        runs.push({
          run_id: runId,
          agent_id: agent.id,
          agent_name: agent.name,
          reused: runningRunId !== null,
        });
        if (runningRunId === null) jobs.push({ agent, runId });
      }
      let multiAgentRunId: string | null = null;
      if (opts.group) {
        const group = await tx.insertMultiAgentRun({ workspaceId, prId, diffOnly });
        multiAgentRunId = group.id;
        await tx.insertMultiAgentLinks(
          runs.map((r, position) => ({
            multiAgentRunId: group.id,
            agentRunId: r.run_id,
            position,
            agentId: r.agent_id,
            agentName: r.agent_name,
          })),
        );
      }
      return { runs, jobs, multiAgentRunId };
    });

    // Fire-and-forget: the HTTP response returns now with the runIds; reviews
    // are persisted as each agent finishes and the client refetches on SSE done.
    // Nothing new to run → skip, the shared pre-work (diff, intent) costs money.
    if (jobs.length > 0) {
      void this.executor.executeRuns(workspaceId, pull, repo, jobs, logger).catch((err) => {
        logger?.error({ prId, err: (err as Error).message }, 'review: background execution crashed');
      });
    }

    return { runs, reviews: [], multi_agent_run_id: multiAgentRunId };
  }

  private publish(runId: string, kind: RunEventKind, msg: string, data?: unknown) {
    return this.container.runBus.publish(runId, kind, msg, data);
  }

  // ===========================================================================
  // Finding actions
  // ===========================================================================

  async actOnFinding(
    workspaceId: string,
    findingId: string,
    action: FindingActionKind,
  ): Promise<{ finding: ReviewDtoFinding }> {
    return actOnFindingImpl(this.repo, workspaceId, findingId, action);
  }

  // ===========================================================================
  // Reads
  // ===========================================================================

  async reviewsForPull(workspaceId: string, prId: string): Promise<ReviewDto[]> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const rows = await this.repo.reviewsForPull(prId);
    const names = new Map<string, string>();
    for (const { review } of rows) {
      if (review.agentId && !names.has(review.agentId)) {
        const a = await this.agents.getById(workspaceId, review.agentId);
        if (a) names.set(review.agentId, a.name);
      }
    }
    return rows.map(({ review, findings }) =>
      reviewToDto(review, findings, review.agentId ? names.get(review.agentId) : null),
    );
  }

  /**
   * PR files grouped by review role, with the current review's finding lines.
   * Reads the persisted `pr_files` (written by the PR detail route); no GitHub call.
   */
  async smartDiff(workspaceId: string, prId: string): Promise<SmartDiff> {
    const pull = await this.repo.getPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const files = await this.repo.getPrFiles(prId);
    const reviews = await this.repo.reviewsForPull(prId);
    return buildSmartDiff(files, currentOpenFindings(reviews));
  }

  /** One run with its status; the review + findings once it is `done`. */
  async getRun(workspaceId: string, runId: string): Promise<RunDetail> {
    await this.assertRunInWorkspace(workspaceId, runId);
    const run = await this.repo.getRun(workspaceId, runId);
    // `pr_id` is set null when the PR is deleted: nothing left to report on.
    if (!run?.pr_id) throw new NotFoundError('Run not found');

    // The review row is written just before the run flips to `done`.
    const row = run.status === 'done' ? await this.repo.reviewForRun(runId) : undefined;
    let review: RunDetail['review'] = null;
    if (row) {
      const { verdict, summary, score, findings } = reviewToDto(row.review, row.findings);
      review = { verdict, summary, score, findings };
    }
    return { ...run, pr_id: run.pr_id, review };
  }

  async getRunTrace(workspaceId: string, runId: string): Promise<RunTrace | undefined> {
    await this.assertRunInWorkspace(workspaceId, runId);
    return this.repo.getRunTrace(runId);
  }

  /**
   * Tenancy guard for every `/runs/:id/*` route. 404 (not 403) so a foreign
   * run id is indistinguishable from a missing one.
   */
  async assertRunInWorkspace(workspaceId: string, runId: string): Promise<void> {
    if (!(await this.repo.runInWorkspace(workspaceId, runId))) {
      throw new NotFoundError('Run not found');
    }
  }
}
