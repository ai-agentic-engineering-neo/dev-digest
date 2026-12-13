import { formatSkills, reviewPullRequest } from '@devdigest/reviewer-core';
import type {
  Agent,
  EvalAgentSummary,
  EvalCase,
  EvalCaseDraft,
  EvalCaseInput,
  EvalCasePatch,
  EvalConfigSnapshot,
  EvalDashboard,
  EvalRunAllResult,
  EvalRunDetail,
  EvalRunScope,
  EvalRunSummary,
  EvalSkipReason,
  Provider,
} from '@devdigest/shared';
import { ConflictError, NotConfiguredError, NotFoundError, UnprocessableError } from '../../platform/errors.js';
import {
  DASHBOARD_RECENT_RUNS,
  EVAL_DEFAULT_STRATEGY,
  EVAL_PR_AUTHOR,
  EVAL_REVIEW_MAX_OUTPUT_TOKENS,
  EVAL_TASK_LINE,
  MAX_ERROR_CHARS,
  MAX_HISTORY_RUNS,
  SPARKLINE_POINTS,
} from './constants.js';
import {
  aggregateMetrics,
  caseStatusOnCreate,
  datasetVersion,
  draftFromFinding,
  isTriaged,
  metricDeltas,
  regressionAlert,
  scoreCase,
  sparkline,
  startBlockReason,
  sumKnownCosts,
  trendPoints,
  validateCase,
  type CaseScore,
} from './domain.js';
import type {
  Clock,
  DiffParser,
  EvalAgents,
  EvalCaseStore,
  EvalPulls,
  EvalRunStore,
  EvalSkills,
  FindingSource,
  FrozenCase,
  LlmResolver,
  Logger,
} from './ports.js';

/**
 * Eval service: cases (drafts, CRUD) and runs. A run freezes its cases and the
 * agent config, reviews each case through the shared engine one after another,
 * and scores in code. It writes only eval tables: no agent_runs, reviews or findings.
 */

export interface EvalServiceDeps {
  cases: EvalCaseStore;
  runs: EvalRunStore;
  findings: FindingSource;
  pulls: EvalPulls;
  agents: EvalAgents;
  skills: EvalSkills;
  llm: LlmResolver;
  parseDiff: DiffParser;
  clock: Clock;
  logger: Logger;
}

/** A started run, and the promise that settles when its background execution ends. */
export interface StartedRun {
  run: EvalRunSummary;
  completion: Promise<void>;
}

/** Overrides of a sensitivity run: it runs the agent's cases with another prompt and model. */
export interface SensitivityOverrides {
  label: string;
  systemPrompt: string;
  provider: Provider;
  model: string;
}

const DAY_MS = 86_400_000;

const BLOCK_MESSAGES: Record<EvalSkipReason, string> = {
  eval_run_in_progress: 'An eval run of this agent is already running',
  no_eval_cases: 'This agent has no active eval case',
  too_many_eval_cases: 'This agent has too many active eval cases for one run',
  not_configured: 'The provider is not configured',
};

const asFrozen = (c: EvalCase): FrozenCase => ({
  id: c.id,
  version: c.version,
  name: c.name,
  kind: c.kind,
  input_diff: c.input_diff,
  input_meta: structuredClone(c.input_meta),
  expected_output: structuredClone(c.expected_output),
});

export class EvalService {
  constructor(private deps: EvalServiceDeps) {}

  // ---- cases -------------------------------------------------------------------

  private async requireAgent(workspaceId: string, agentId: string): Promise<Agent> {
    const agent = await this.deps.agents.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    return agent;
  }

  private assertValid(input: Pick<EvalCaseInput, 'input_diff' | 'expected_output'>): void {
    const err = validateCase(input, this.deps.parseDiff);
    if (err) throw new UnprocessableError(err.code, err.message, err.index === undefined ? undefined : { index: err.index });
  }

  /** An unsaved case for an accepted (must find) or dismissed (must not flag) finding. Writes nothing. */
  async draftFromFinding(workspaceId: string, findingId: string): Promise<EvalCaseDraft> {
    const src = await this.deps.findings.findingForEvalDraft(workspaceId, findingId);
    if (!src) throw new NotFoundError('Finding not found');
    if (!isTriaged(src.finding)) {
      throw new ConflictError('finding_not_triaged', 'Accept or dismiss the finding first');
    }
    if (!src.agentId) {
      throw new ConflictError('finding_has_no_agent', 'The review of this finding has no agent');
    }
    const existing = await this.deps.cases.bySourceFinding(workspaceId, findingId);
    if (existing) {
      throw new ConflictError('eval_case_exists', 'This finding is already an eval case', {
        case_id: existing.id,
        owner_id: existing.owner_id,
      });
    }
    const pull = await this.deps.pulls.getById(workspaceId, src.prId);
    if (!pull) throw new NotFoundError('Pull request not found');
    const { files } = await this.deps.pulls.filesAndCommits(src.prId);
    const patch = files.find((f) => f.path === src.finding.file)?.patch;
    if (!patch) throw new ConflictError('diff_unavailable', 'The diff of this file is not available');
    return draftFromFinding({
      finding: src.finding,
      prTitle: pull.title,
      prBody: pull.body,
      patch,
      agentId: src.agentId,
    });
  }

  async listCases(workspaceId: string, agentId: string): Promise<EvalCase[]> {
    await this.requireAgent(workspaceId, agentId);
    return this.deps.cases.listForAgent(workspaceId, agentId);
  }

  async createCase(workspaceId: string, agentId: string, input: EvalCaseInput): Promise<EvalCase> {
    await this.requireAgent(workspaceId, agentId);
    let sourceDismissed = false;
    if (input.source_finding_id) {
      const src = await this.deps.findings.findingForEvalDraft(workspaceId, input.source_finding_id);
      if (!src) throw new NotFoundError('Finding not found');
      const existing = await this.deps.cases.bySourceFinding(workspaceId, input.source_finding_id);
      if (existing) {
        throw new ConflictError('eval_case_exists', 'This finding is already an eval case', {
          case_id: existing.id,
          owner_id: existing.owner_id,
        });
      }
      sourceDismissed = src.finding.dismissed_at != null;
    }
    this.assertValid(input);
    return this.deps.cases.insert(workspaceId, agentId, {
      name: input.name,
      kind: input.kind,
      status: caseStatusOnCreate(input, sourceDismissed),
      input_diff: input.input_diff,
      input_meta: input.input_meta,
      expected_output: input.expected_output,
      notes: input.notes ?? null,
      source_finding_id: input.source_finding_id ?? null,
    });
  }

  async updateCase(workspaceId: string, caseId: string, patch: EvalCasePatch): Promise<EvalCase> {
    const existing = await this.deps.cases.get(workspaceId, caseId);
    if (!existing) throw new NotFoundError('Eval case not found');
    this.assertValid({
      input_diff: patch.input_diff ?? existing.input_diff,
      expected_output: patch.expected_output ?? existing.expected_output,
    });
    const updated = await this.deps.cases.update(workspaceId, caseId, patch);
    if (!updated) throw new NotFoundError('Eval case not found');
    return updated;
  }

  async deleteCase(workspaceId: string, caseId: string): Promise<void> {
    if (!(await this.deps.cases.remove(workspaceId, caseId))) throw new NotFoundError('Eval case not found');
  }

  // ---- starting runs ---------------------------------------------------------------

  startSuiteRun(workspaceId: string, agentId: string): Promise<StartedRun> {
    return this.startFor(workspaceId, agentId, 'suite');
  }

  async startCaseRun(workspaceId: string, caseId: string): Promise<StartedRun> {
    const c = await this.deps.cases.get(workspaceId, caseId);
    if (!c) throw new NotFoundError('Eval case not found');
    const agent = await this.requireAgent(workspaceId, c.owner_id);
    return this.start(workspaceId, agent, [c], 'case', null);
  }

  startSensitivityRun(workspaceId: string, agentId: string, overrides: SensitivityOverrides): Promise<StartedRun> {
    return this.startFor(workspaceId, agentId, 'sensitivity', overrides);
  }

  private async startFor(
    workspaceId: string,
    agentId: string,
    scope: 'suite' | 'sensitivity',
    overrides: SensitivityOverrides | null = null,
  ): Promise<StartedRun> {
    const agent = await this.requireAgent(workspaceId, agentId);
    const active = await this.deps.cases.activeForAgent(workspaceId, agentId);
    return this.start(workspaceId, agent, active, scope, overrides);
  }

  /** The one path of every run: checks, config snapshot, frozen cases, then background execution. */
  private async start(
    workspaceId: string,
    agent: Agent,
    cases: EvalCase[],
    scope: EvalRunScope,
    overrides: SensitivityOverrides | null,
  ): Promise<StartedRun> {
    const hasRunning = await this.deps.runs.hasRunning(agent.id);
    const reason =
      scope === 'case'
        ? hasRunning
          ? 'eval_run_in_progress'
          : null
        : startBlockReason({ hasRunning, activeCount: cases.length });
    if (reason) throw new ConflictError(reason, BLOCK_MESSAGES[reason]);

    const provider = overrides?.provider ?? agent.provider;
    // Resolve before storing anything: a missing key leaves no run behind.
    const llm = await this.deps.llm(provider);

    const skills = await this.deps.skills.effectiveSkills(agent.id);
    const config: EvalConfigSnapshot = {
      provider,
      model: overrides?.model ?? agent.model,
      system_prompt: overrides?.systemPrompt ?? agent.system_prompt,
      strategy: agent.strategy ?? EVAL_DEFAULT_STRATEGY,
      skills: skills.map((s) => ({
        id: s.id,
        name: s.name,
        version: s.version,
        body: s.body,
        type: s.type,
        description: s.description,
      })),
    };
    const frozen = cases.map(asFrozen);
    const started = await this.deps.runs.startRun(
      {
        workspaceId,
        agentId: agent.id,
        scope,
        label: overrides ? `sensitivity:${overrides.label}` : null,
        provider,
        model: config.model,
        agentVersion: agent.version,
        datasetVersion: datasetVersion(frozen),
        config,
      },
      frozen,
    );
    if ('conflict' in started) throw new ConflictError('eval_run_in_progress', BLOCK_MESSAGES.eval_run_in_progress);

    const completion = this.execute(started.run.id, frozen, config, llm).catch((err: unknown) => {
      this.deps.logger.error({ runId: started.run.id, err: String(err) }, 'eval run crashed');
    });
    return { run: started.run, completion };
  }

  /** Review each frozen case in order, score it in code, store the result. No transaction spans an LLM call. */
  private async execute(
    runId: string,
    frozen: readonly FrozenCase[],
    config: EvalConfigSnapshot,
    llm: Awaited<ReturnType<LlmResolver>>,
  ): Promise<void> {
    const startedAt = this.deps.clock().getTime();
    try {
      const scores: CaseScore[] = [];
      const costs: (number | null)[] = [];
      let errored = 0;
      const skills = config.skills.length
        ? formatSkills(config.skills.map((s) => ({ name: s.name, description: s.description ?? '', body: s.body })))
        : undefined;

      for (const [position, c] of frozen.entries()) {
        const caseStart = this.deps.clock().getTime();
        try {
          const outcome = await reviewPullRequest({
            systemPrompt: config.system_prompt,
            model: config.model,
            diff: this.deps.parseDiff(c.input_diff),
            llm,
            strategy: config.strategy,
            maxTokens: EVAL_REVIEW_MAX_OUTPUT_TOKENS,
            ...(skills ? { skills } : {}),
            ...(c.input_meta.body ? { prDescription: c.input_meta.body } : {}),
            prMeta: { title: c.input_meta.title, author: EVAL_PR_AUTHOR },
            task: EVAL_TASK_LINE,
          });
          const score = scoreCase(c.kind, c.expected_output, outcome.review.findings, outcome.dropped.length);
          scores.push(score);
          costs.push(outcome.costUsd);
          await this.deps.runs.saveCaseResult(runId, position, {
            status: score.status,
            error: null,
            predictions: outcome.review.findings,
            dropped: outcome.dropped,
            matched: score.matched,
            predictedCount: score.predictedCount,
            costUsd: outcome.costUsd,
            durationMs: this.deps.clock().getTime() - caseStart,
            finishedAt: this.deps.clock(),
          });
        } catch (err) {
          errored++;
          const message = (err instanceof Error ? err.message : String(err)).slice(0, MAX_ERROR_CHARS);
          await this.deps.runs.saveCaseResult(runId, position, {
            status: 'error',
            error: message,
            predictions: null,
            dropped: null,
            matched: null,
            predictedCount: null,
            costUsd: null,
            durationMs: this.deps.clock().getTime() - caseStart,
            finishedAt: this.deps.clock(),
          });
        }
      }

      const allFailed = scores.length === 0;
      await this.deps.runs.finishRun(runId, {
        status: allFailed ? 'failed' : 'done',
        error: allFailed ? 'all_cases_failed' : null,
        metrics: allFailed ? null : aggregateMetrics(scores, errored),
        costUsd: sumKnownCosts(costs),
        durationMs: this.deps.clock().getTime() - startedAt,
        finishedAt: this.deps.clock(),
      });
    } catch (err) {
      await this.deps.runs.finishRun(runId, {
        status: 'failed',
        error: (err instanceof Error ? err.message : String(err)).slice(0, MAX_ERROR_CHARS),
        metrics: null,
        costUsd: null,
        durationMs: this.deps.clock().getTime() - startedAt,
        finishedAt: this.deps.clock(),
      });
      throw err;
    }
  }

  /** A suite run for every enabled agent that can start one; the others come back with the reason. */
  async runAll(workspaceId: string): Promise<EvalRunAllResult> {
    const result: EvalRunAllResult = { started: [], skipped: [] };
    for (const agent of await this.deps.agents.list(workspaceId)) {
      if (!agent.enabled) continue;
      try {
        result.started.push((await this.startSuiteRun(workspaceId, agent.id)).run);
      } catch (err) {
        const reason = this.skipReason(err);
        if (!reason) throw err;
        result.skipped.push({ agent_id: agent.id, agent_name: agent.name, reason });
      }
    }
    return result;
  }

  private skipReason(err: unknown): EvalSkipReason | null {
    if (err instanceof NotConfiguredError) return 'not_configured';
    if (err instanceof ConflictError && err.code in BLOCK_MESSAGES) return err.code as EvalSkipReason;
    return null;
  }

  // ---- reads -------------------------------------------------------------------------

  async getRun(workspaceId: string, runId: string): Promise<EvalRunDetail> {
    const run = await this.deps.runs.getDetail(workspaceId, runId);
    if (!run) throw new NotFoundError('Eval run not found');
    const agent = await this.deps.agents.getById(workspaceId, run.agent_id);
    return { ...run, agent_name: agent?.name ?? null };
  }

  async listRuns(workspaceId: string, agentId: string): Promise<EvalRunSummary[]> {
    const agent = await this.requireAgent(workspaceId, agentId);
    const runs = await this.deps.runs.listRunsForAgent(workspaceId, agentId, MAX_HISTORY_RUNS);
    return runs.map((r) => ({ ...r, agent_name: agent.name }));
  }

  async agentSummary(workspaceId: string, agentId: string, days: number): Promise<EvalAgentSummary> {
    const agent = await this.requireAgent(workspaceId, agentId);
    const since = new Date(this.deps.clock().getTime() - days * DAY_MS).toISOString();
    const named = (r: EvalRunSummary | undefined): EvalRunSummary | null =>
      r ? { ...r, agent_name: agent.name } : null;
    const [lastTwo, doneSince, inRange, active] = await Promise.all([
      this.deps.runs.latestDoneSuite(workspaceId, agentId, 2),
      this.deps.runs.doneSuiteSince(workspaceId, agentId, since),
      this.deps.runs.listSince(workspaceId, agentId, since, MAX_HISTORY_RUNS),
      this.deps.cases.activeForAgent(workspaceId, agentId),
    ]);
    const latest = named(lastTwo[0]);
    const previous = named(lastTwo[1]);
    return {
      agent: { id: agent.id, name: agent.name, provider: agent.provider, model: agent.model, version: agent.version },
      days,
      active_case_count: active.length,
      latest,
      previous,
      deltas: metricDeltas(latest?.metrics ?? null, previous?.metrics ?? null),
      trend: trendPoints(doneSince, since),
      runs: inRange.map((r) => ({ ...r, agent_name: agent.name })),
      alert:
        latest?.metrics && previous?.metrics
          ? regressionAlert(
              { metrics: latest.metrics, agent_version: latest.agent_version },
              { metrics: previous.metrics },
            )
          : null,
    };
  }

  async dashboard(workspaceId: string): Promise<EvalDashboard> {
    const [counts, agents, recent] = await Promise.all([
      this.deps.cases.countByAgent(workspaceId),
      this.deps.agents.list(workspaceId),
      this.deps.runs.recent(workspaceId, DASHBOARD_RECENT_RUNS),
    ]);
    const names = new Map(agents.map((a) => [a.id, a.name]));
    const countOf = new Map(counts.map((c) => [c.agentId, c]));
    const rows = await Promise.all(
      agents.flatMap((a) => {
        const count = countOf.get(a.id);
        if (!count) return [];
        return [
          (async () => {
            const done = await this.deps.runs.latestDoneSuite(workspaceId, a.id, SPARKLINE_POINTS);
            return {
              agent_id: a.id,
              name: a.name,
              provider: a.provider,
              model: a.model,
              enabled: a.enabled,
              active_case_count: count.active,
              latest: done[0] ? { ...done[0], agent_name: a.name } : null,
              sparkline: sparkline(done),
            };
          })(),
        ];
      }),
    );
    return {
      agents: rows,
      recent_runs: recent.map((r) => ({ ...r, agent_name: names.get(r.agent_id) ?? null })),
    };
  }

  /** Boot: a run left `running` by a stopped process can never finish. */
  reapInterrupted(): Promise<number> {
    return this.deps.runs.failInterrupted(this.deps.clock());
  }
}
