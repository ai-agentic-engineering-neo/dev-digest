import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ActiveRun, FindingRecord, ReviewRecord, RunSummary, RunTrace } from '@devdigest/shared';

/**
 * A2 — review data-access. The ONLY layer touching the DB for the review
 * domain. Owns `reviews`, `findings`, and persists the
 * observability rows `agent_runs` + `run_traces` (one trace doc per run).
 * Pull requests belong to the pulls module (see ports.ts `PullAccess`).
 *
 * Rows stop here: every method returns a contract or a domain.ts type.
 *
 * The query implementations are colocated, split by aggregate, under
 * `./repository/` (review+findings, agent runs). This class
 * composes them so its public API stays identical.
 */

import * as reviewRepo from './repository/review.repo.js';
import * as runRepo from './repository/run.repo.js';
import * as externalRunRepo from './repository/external-run.repo.js';
import type { ExternalRunInsert, ExternalRunStore, ReviewOutcome, ReviewStore, RunCompletion } from './ports.js';
import type { EstimateRunRow } from './repository/run.repo.js';

export type { EstimateRunRow };

export class ReviewRepository implements ReviewStore, ExternalRunStore {
  constructor(private db: Db) {}

  /** Record a CI run (`source = 'ci'`, no pull request) for the ci module's ingest. */
  insertExternalRun(v: ExternalRunInsert): Promise<{ id: string }> {
    return externalRunRepo.insertExternalRun(this.db, v);
  }

  // ---- reviews + findings -------------------------------------------------

  /**
   * A finished run, saved atomically. The guarded run update goes first: when
   * the run is no longer `running` (cancelled meanwhile) nothing is written and
   * the result is null. Any failure rolls the whole outcome back, so a run never
   * ends with a review that has lost its findings or its trace.
   */
  saveReviewOutcome(outcome: ReviewOutcome): Promise<{ reviewId: string } | null> {
    return this.db.transaction(async (tx) => {
      const stillRunning = await runRepo.completeAgentRun(tx, outcome.runId, outcome.completion);
      if (!stillRunning) return null;
      const review = await reviewRepo.insertReview(tx, outcome.review);
      await reviewRepo.insertFindings(tx, review.id, outcome.findings);
      await runRepo.saveRunTrace(tx, outcome.runId, outcome.trace);
      return { reviewId: review.id };
    });
  }

  /** Reviews for a PR (newest first), each with its findings. */
  reviewsForPull(prId: string): Promise<ReviewRecord[]> {
    return reviewRepo.reviewsForPull(this.db, prId);
  }

  /** In-flight runs for a PR (status='running') — the server-side source of
   *  truth for "which agents are running now". Joined with the agent name. */
  activeRunsForPull(
    workspaceId: string,
    prId: string,
  ): Promise<ActiveRun[]> {
    return runRepo.activeRunsForPull(this.db, workspaceId, prId);
  }

  /** All runs for a PR (any status), newest first — the PR run history. */
  listRunsForPull(workspaceId: string, prId: string): Promise<RunSummary[]> {
    return runRepo.listRunsForPull(this.db, workspaceId, prId);
  }

  /** Delete one agent run (+ its trace via FK cascade). Workspace-scoped. */
  deleteAgentRun(workspaceId: string, runId: string): Promise<boolean> {
    return runRepo.deleteAgentRun(this.db, workspaceId, runId);
  }

  /** A run's status in the workspace; undefined when there is no such run. */
  getRunStatus(workspaceId: string, runId: string): Promise<{ status: string | null } | undefined> {
    return runRepo.getRunStatus(this.db, workspaceId, runId);
  }

  /** Mark a still-running run as cancelled (no-op if it already finished). */
  cancelRunIfRunning(runId: string): Promise<boolean> {
    return runRepo.cancelRunIfRunning(this.db, runId);
  }

  /** On boot: any run still 'running' is orphaned (its process died / restarted),
   *  so mark it failed. Prevents permanently stuck "running" runs in the UI. */
  reapStaleRunningRuns(): Promise<number> {
    return runRepo.reapStaleRunningRuns(this.db);
  }

  /** Delete a whole review (one agent's run) + its findings (cascade), scoped
   *  to the workspace. Returns false if not found in the workspace. */
  deleteReview(workspaceId: string, reviewId: string): Promise<boolean> {
    return reviewRepo.deleteReview(this.db, workspaceId, reviewId);
  }

  // ---- multi-agent estimates (read through a port wired in the container) -----

  /** Past `done` local runs of the agent's current model: newest on this PR and newest `limit` anywhere. */
  estimateRunsForAgent(
    workspaceId: string,
    agentId: string,
    model: string,
    prId: string,
    limit: number,
  ): Promise<{ thisPr: EstimateRunRow | null; recent: EstimateRunRow[] }> {
    return runRepo.estimateRunsForAgent(this.db, workspaceId, agentId, model, prId, limit);
  }

  /** Each agent's newest `review`-kind summary on a PR, from a `done` run. */
  latestReviewSummaries(
    workspaceId: string,
    prId: string,
    agentIds: string[],
  ): Promise<{ agentId: string; summary: string | null }[]> {
    return reviewRepo.latestReviewSummaries(this.db, workspaceId, prId, agentIds);
  }

  // ---- PR-list rollups (the pulls module reads these through a port) -----

  reviewRefsForPulls(
    prIds: string[],
  ): Promise<{ id: string; prId: string; agentId: string | null; score: number | null }[]> {
    return reviewRepo.reviewRefsForPulls(this.db, prIds);
  }

  findingSeverities(reviewIds: string[]): Promise<{ reviewId: string; severity: string }[]> {
    return reviewRepo.findingSeverities(this.db, reviewIds);
  }

  runCostsForPulls(prIds: string[]): Promise<{ prId: string; costUsd: number }[]> {
    return runRepo.runCostsForPulls(this.db, prIds);
  }

  // ---- finding actions ----------------------------------------------------

  /** The workspace a finding belongs to (through its review), if it exists. */
  findingWorkspace(findingId: string): Promise<string | undefined> {
    return reviewRepo.findingWorkspace(this.db, findingId);
  }

  /** A finding with its review's agent and pull request, in one workspace (eval case drafts). */
  findingForEvalDraft(
    workspaceId: string,
    findingId: string,
  ): Promise<{ finding: FindingRecord; agentId: string | null; prId: string } | undefined> {
    return reviewRepo.findingForEvalDraft(this.db, workspaceId, findingId);
  }

  setFindingAccepted(findingId: string, at: Date | null): Promise<FindingRecord | undefined> {
    return reviewRepo.setFindingAccepted(this.db, findingId, at);
  }

  setFindingDismissed(findingId: string, at: Date | null): Promise<FindingRecord | undefined> {
    return reviewRepo.setFindingDismissed(this.db, findingId, at);
  }

  // ---- observability: agent_runs + run_traces ----------------------------

  /** Create an agent_runs row in `running` state; returns its id (= the runId). */
  createAgentRun(values: {
    workspaceId: string;
    agentId: string | null;
    prId: string;
    provider: string | null;
    model: string | null;
  }): Promise<string> {
    return runRepo.createAgentRun(this.db, values);
  }

  async completeAgentRun(runId: string, values: RunCompletion): Promise<void> {
    await runRepo.completeAgentRun(this.db, runId, values);
  }

  /** Persist the WHOLE run log as ONE document. PK = runId → agent_runs. */
  saveRunTrace(runId: string, trace: RunTrace): Promise<void> {
    return runRepo.saveRunTrace(this.db, runId, trace);
  }

  getRunTrace(runId: string): Promise<RunTrace | undefined> {
    return runRepo.getRunTrace(this.db, runId);
  }
}
