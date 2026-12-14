import type {
  EvalCase,
  EvalCaseInput,
  EvalCasePatch,
  EvalCasePreview,
  EvalCompare,
  EvalDashboard,
  EvalPromoteResult,
  EvalExpectation,
  EvalRunAllResult,
  EvalRunDetail,
  EvalRunPage,
  EvalRunStarted,
  FindingEvalLinks,
} from '@devdigest/shared';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { Container } from '../../platform/container.js';
import { MAX_CASE_CHANGED_LINES } from './constants.js';
import {
  buildCaseResults,
  buildPreviewDiff,
  countChangedLines,
  ownerOf,
  suggestCaseName,
  validateCase,
} from './helpers.js';
import { caseDto, deltaPoints, runSummaryDto, trendPointDto } from './mappers.js';
import type { EvalRunExecutor } from './run-executor.js';
import type { EvalRepository } from './repository.js';
import type { FindingPreviewSource } from './types.js';

type Logger = { error: (obj: unknown, msg?: string) => void };
type AgentRow = NonNullable<Awaited<ReturnType<Container['agentsRepo']['getById']>>>;

/** Eval use cases: cases, frozen runs, comparison and dashboard. */
export class EvalService {
  constructor(
    private repo: EvalRepository,
    private agentsRepo: Container['agentsRepo'],
    private executor: EvalRunExecutor,
    private clock: () => Date,
    private logger?: Logger,
  ) {}

  // ---- preview / links -----------------------------------------------------

  /** Guards shared by preview and save-from-finding. */
  private async loadGuardedSource(workspaceId: string, findingId: string): Promise<FindingPreviewSource> {
    const src = await this.repo.loadFindingPreview(workspaceId, findingId);
    if (!src) throw new NotFoundError('Finding not found');
    const { finding } = src;
    if (!finding.acceptedAt && !finding.dismissedAt) {
      throw new AppError('finding_not_acted_on', 'Accept or dismiss the finding first', 422);
    }
    if (!finding.reviewAgentId || !src.agent) {
      throw new AppError('finding_has_no_agent', "The finding's review has no agent", 422);
    }
    if (src.existingCaseId) {
      throw new AppError('eval_case_exists', 'An eval case already exists for this finding', 409, {
        case_id: src.existingCaseId,
      });
    }
    const hasPatch = src.files.some((f) => f.path === finding.file && f.patch);
    if (!hasPatch) {
      throw new AppError('finding_file_has_no_patch', 'The stored diff has no patch for the finding file', 422);
    }
    return src;
  }

  async preview(workspaceId: string, findingId: string, scope: 'pr' | 'file'): Promise<EvalCasePreview> {
    const src = await this.loadGuardedSource(workspaceId, findingId);
    const { finding } = src;
    const { diff, paths } = buildPreviewDiff(src.files, scope, finding.file);
    const changed = countChangedLines(parseUnifiedDiff(diff));
    const tooLarge = changed > MAX_CASE_CHANGED_LINES;
    if (scope === 'file' && tooLarge) throw this.tooLarge();
    const accepted = finding.acceptedAt !== null;
    const expectation: EvalExpectation = {
      kind: accepted ? 'must_find' : 'must_not_flag',
      file: finding.file,
      start_line: finding.startLine,
      end_line: finding.endLine,
      severity: finding.severity,
      category: finding.category,
      title: finding.title,
    };
    return {
      agent_id: src.agent!.id,
      agent_name: src.agent!.name,
      source_finding_id: finding.id,
      status: accepted ? 'confirmed' : 'draft',
      suggested_name: suggestCaseName(finding.title, src.existingNames),
      input_diff: diff,
      input_files: paths,
      pr_meta: { title: src.pull.title, description: src.pull.body },
      expectations: [expectation] as EvalCasePreview['expectations'],
      changed_lines: changed,
      too_large: tooLarge,
    };
  }

  async linksForPull(workspaceId: string, prId: string): Promise<FindingEvalLinks> {
    const links = await this.repo.linksForPull(workspaceId, prId);
    return { links: links.map((l) => ({ finding_id: l.findingId, case_id: l.caseId })) };
  }

  // ---- cases ---------------------------------------------------------------

  private tooLarge(): AppError {
    return new AppError(
      'case_diff_too_large',
      `The case diff exceeds ${MAX_CASE_CHANGED_LINES} changed lines`,
      422,
    );
  }

  /** Validate diff + expectations and the changed-line cap; returns the changed paths. */
  private checkCaseContent(diff: string, expectations: EvalExpectation[]): string[] {
    const parsed = parseUnifiedDiff(diff);
    const v = validateCase({ input_diff: diff, expectations }, parsed);
    if (!v.ok) throw new AppError('invalid_case', v.message, 422, { field: v.field });
    if (countChangedLines(parsed) > MAX_CASE_CHANGED_LINES) throw this.tooLarge();
    return parsed.files.map((f) => f.path);
  }

  private async requireAgent(workspaceId: string, agentId: string): Promise<AgentRow> {
    const agent = await this.agentsRepo.getById(workspaceId, agentId);
    if (!agent) throw new NotFoundError('Agent not found');
    return agent;
  }

  async createCase(workspaceId: string, agentId: string, input: EvalCaseInput): Promise<EvalCase> {
    await this.requireAgent(workspaceId, agentId);
    const expectations = input.expectations as EvalExpectation[];
    const files = this.checkCaseContent(input.input_diff, expectations);

    let status: 'confirmed' | 'draft' = 'confirmed';
    if (input.source_finding_id) {
      const src = await this.loadGuardedSource(workspaceId, input.source_finding_id);
      if (src.finding.reviewAgentId !== agentId) {
        throw new AppError('invalid_case', "The case owner must be the review's agent", 422, {
          field: 'source_finding_id',
        });
      }
      status = src.finding.acceptedAt ? 'confirmed' : 'draft';
    }

    const row = await this.repo.withTx(async (tx) => {
      const created = await this.repo.insertCase(
        {
          workspaceId,
          agentId,
          skillId: null,
          name: input.name,
          status,
          inputDiff: input.input_diff,
          inputFiles: files,
          prMeta: input.pr_meta,
          expectations,
          sourceFindingId: input.source_finding_id ?? null,
          notes: input.notes ?? null,
        },
        tx,
      );
      if (status === 'confirmed') await this.repo.bumpDatasetVersion(workspaceId, { kind: 'agent', agentId }, tx);
      return created;
    });
    return caseDto(row, undefined);
  }

  async listCases(workspaceId: string, agentId: string): Promise<EvalCase[]> {
    await this.requireAgent(workspaceId, agentId);
    const [cases, last] = await Promise.all([
      this.repo.listCases(workspaceId, agentId),
      this.repo.lastResults({ kind: 'agent', agentId }),
    ]);
    return cases.map((c) => caseDto(c, last.get(c.id)));
  }

  async getCase(workspaceId: string, id: string): Promise<EvalCase> {
    const c = await this.repo.getCase(workspaceId, id);
    if (!c) throw new NotFoundError('Eval case not found');
    const last = await this.repo.lastResults(ownerOf(c));
    return caseDto(c, last.get(c.id));
  }

  async updateCase(workspaceId: string, id: string, patch: EvalCasePatch): Promise<EvalCase> {
    const existing = await this.repo.getCase(workspaceId, id);
    if (!existing) throw new NotFoundError('Eval case not found');

    const diff = patch.input_diff ?? existing.inputDiff;
    const expectations = (patch.expectations ?? existing.expectations) as EvalExpectation[];
    const contentChanged =
      patch.input_diff !== undefined || patch.expectations !== undefined || patch.pr_meta !== undefined;
    const recheck = patch.input_diff !== undefined || patch.expectations !== undefined;
    const files = recheck ? this.checkCaseContent(diff, expectations) : existing.inputFiles;

    const nextStatus = patch.status ?? existing.status;
    // Draft edits never change the dataset; a case that is or becomes confirmed does.
    const affectsDataset =
      (existing.status === 'confirmed' || nextStatus === 'confirmed') &&
      (contentChanged || patch.name !== undefined || nextStatus !== existing.status);

    const row = await this.repo.withTx(async (tx) => {
      const updated = await this.repo.updateCase(
        workspaceId,
        id,
        {
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.input_diff !== undefined ? { inputDiff: patch.input_diff } : {}),
          ...(recheck ? { inputFiles: files } : {}),
          ...(patch.pr_meta !== undefined ? { prMeta: patch.pr_meta } : {}),
          ...(patch.expectations !== undefined ? { expectations } : {}),
          ...(patch.notes !== undefined ? { notes: patch.notes ?? null } : {}),
        },
        this.clock(),
        tx,
      );
      if (!updated) throw new NotFoundError('Eval case not found');
      if (affectsDataset) await this.repo.bumpDatasetVersion(workspaceId, ownerOf(existing), tx);
      return updated;
    });
    const last = await this.repo.lastResults(ownerOf(row));
    return caseDto(row, last.get(row.id));
  }

  async deleteCase(workspaceId: string, id: string): Promise<{ ok: true }> {
    const existing = await this.repo.getCase(workspaceId, id);
    if (!existing) throw new NotFoundError('Eval case not found');
    await this.repo.withTx(async (tx) => {
      await this.repo.deleteCase(workspaceId, id, tx);
      if (existing.status === 'confirmed') {
        await this.repo.bumpDatasetVersion(workspaceId, ownerOf(existing), tx);
      }
    });
    return { ok: true };
  }

  // ---- runs ----------------------------------------------------------------

  /** Freeze the snapshot and insert the running row (one transaction). */
  private createRun(workspaceId: string, agent: AgentRow, trials: number): Promise<string> {
    return this.repo.withTx(async (tx) => {
      const cases = await this.repo.confirmedCases(workspaceId, { kind: 'agent', agentId: agent.id }, tx);
      if (cases.length === 0) {
        throw new AppError('no_eval_cases', 'The agent has no confirmed eval cases', 422);
      }
      const linked = await this.agentsRepo.linkedSkills(agent.id);
      const skills = linked
        .filter((l) => l.skill.enabled === true)
        .sort((a, b) => a.order - b.order)
        .map((l) => ({
          id: l.skill.id,
          name: l.skill.name,
          description: l.skill.description,
          version: l.skill.version,
          body: l.skill.body,
        }));
      return this.repo.insertRun(
        {
          workspaceId,
          owner: { kind: 'agent', agentId: agent.id },
          trials,
          datasetVersion: await this.repo.datasetVersion({ kind: 'agent', agentId: agent.id }, tx),
          agentVersion: agent.version,
          provider: agent.provider,
          model: agent.model,
          strategy: agent.strategy,
          snapshot: {
            system_prompt: agent.systemPrompt,
            skills,
            cases: cases.map((c) => ({
              case_id: c.id,
              name: c.name,
              input_diff: c.inputDiff,
              pr_meta: c.prMeta,
              expectations: c.expectations,
            })),
          },
        },
        tx,
      );
    });
  }

  async startRun(workspaceId: string, agentId: string, trials: number): Promise<EvalRunStarted> {
    const agent = await this.requireAgent(workspaceId, agentId);
    const runId = await this.createRun(workspaceId, agent, trials);
    this.executor.execute(runId).catch((err) => {
      this.logger?.error({ err: (err as Error).message, runId }, 'eval run failed');
    });
    return { run_id: runId, status: 'running' };
  }

  async runAll(workspaceId: string, trials: number): Promise<EvalRunAllResult> {
    const agents = await this.agentsRepo.list(workspaceId);
    const counts = await this.repo.confirmedCounts(workspaceId);
    const started: EvalRunAllResult['started'] = [];
    const skipped: EvalRunAllResult['skipped'] = [];
    for (const agent of agents) {
      if (!counts.get(agent.id)) {
        skipped.push({ agent_id: agent.id, reason: 'no_eval_cases' });
        continue;
      }
      try {
        started.push({ agent_id: agent.id, run_id: await this.createRun(workspaceId, agent, trials) });
      } catch (err) {
        if (err instanceof AppError && err.code === 'eval_run_in_progress') {
          skipped.push({ agent_id: agent.id, reason: 'eval_run_in_progress' });
        } else if (err instanceof AppError && err.code === 'no_eval_cases') {
          skipped.push({ agent_id: agent.id, reason: 'no_eval_cases' });
        } else {
          throw err;
        }
      }
    }
    if (started.length > 0) {
      this.executor.executeChain(started.map((s) => s.run_id)).catch((err) => {
        this.logger?.error({ err: (err as Error).message }, 'eval run-all failed');
      });
    }
    return { started, skipped };
  }

  async cancel(workspaceId: string, runId: string): Promise<{ ok: true }> {
    const res = await this.repo.cancelIfRunning(workspaceId, runId, this.clock());
    if (!res) throw new NotFoundError('Eval run not found');
    return { ok: true };
  }

  /** Restore a run's frozen system prompt onto its agent (prompt only). */
  async promote(workspaceId: string, runId: string, expectedVersion: number): Promise<EvalPromoteResult> {
    const run = await this.repo.getRunForPromote(workspaceId, runId);
    if (!run) throw new NotFoundError('Eval run not found');
    if (run.status !== 'succeeded' && run.status !== 'partial') {
      throw new AppError('run_not_promotable', `A ${run.status} run cannot be promoted`, 422);
    }
    const res = await this.agentsRepo.updateSystemPromptIfVersion(
      workspaceId,
      run.agentId,
      expectedVersion,
      run.systemPrompt,
    );
    switch (res.kind) {
      case 'not_found':
        throw new NotFoundError('Agent not found');
      case 'agent_changed':
        throw new AppError('agent_changed', 'The agent was changed since the comparison was opened', 409, {
          current_version: res.currentVersion,
        });
      case 'already_current':
        throw new AppError('already_current', "The agent already has this run's system prompt", 409);
      case 'updated':
        return {
          agent_id: run.agentId,
          agent_version_before: res.before,
          agent_version_after: res.after,
          restored_from_version: run.agentVersion,
        };
    }
  }

  async getRun(workspaceId: string, runId: string): Promise<EvalRunDetail> {
    const run = await this.repo.getRunDetail(workspaceId, runId);
    if (!run) throw new NotFoundError('Eval run not found');
    const frozen = await this.repo.frozenCases(runId);
    return {
      ...runSummaryDto(run),
      system_prompt: run.systemPrompt,
      results: buildCaseResults(frozen, run.results),
    };
  }

  async listRuns(
    workspaceId: string,
    agentId: string,
    q: { since?: string | undefined; cursor?: string | undefined },
  ): Promise<EvalRunPage> {
    await this.requireAgent(workspaceId, agentId);
    const page = await this.repo.listRuns(workspaceId, agentId, {
      ...(q.since ? { since: new Date(q.since) } : {}),
      ...(q.cursor ? { cursor: q.cursor } : {}),
    });
    return {
      runs: page.runs.map(runSummaryDto),
      next_cursor: page.nextCursor,
      trend: page.trend.map(trendPointDto),
    };
  }

  async compare(workspaceId: string, aId: string, bId: string): Promise<EvalCompare> {
    const [a, b] = await Promise.all([
      this.repo.getRunRecord(workspaceId, aId),
      this.repo.getRunRecord(workspaceId, bId),
    ]);
    if (!a || !b) throw new NotFoundError('Eval run not found');
    const finished = (s: string) => s === 'succeeded' || s === 'partial';
    if (a.agentId !== b.agentId) {
      throw new AppError('compare_invalid', 'Runs of different agents cannot be compared', 422);
    }
    if (!finished(a.status) || !finished(b.status)) {
      throw new AppError('compare_invalid', 'Both runs must be finished', 422);
    }
    return {
      a: runSummaryDto(a),
      b: runSummaryDto(b),
      delta: {
        recall: deltaPoints(a.metrics?.recall ?? null, b.metrics?.recall ?? null),
        precision: deltaPoints(a.metrics?.precision ?? null, b.metrics?.precision ?? null),
        grounding_pass_rate: deltaPoints(
          a.metrics?.grounding_pass_rate ?? null,
          b.metrics?.grounding_pass_rate ?? null,
        ),
        cost_usd:
          a.costUsd === null || b.costUsd === null
            ? null
            : Math.round((b.costUsd - a.costUsd) * 1e6) / 1e6,
      },
      same_dataset: a.datasetVersion === b.datasetVersion,
    };
  }

  async dashboard(workspaceId: string): Promise<EvalDashboard> {
    const [agents, data] = await Promise.all([
      this.agentsRepo.list(workspaceId),
      this.repo.dashboardData(workspaceId),
    ]);
    return {
      agents: agents.map((a) => {
        const latest = data.latest.get(a.id);
        return {
          agent_id: a.id,
          name: a.name,
          provider: a.provider,
          model: a.model,
          enabled: a.enabled,
          running_run_id: data.running.get(a.id) ?? null,
          latest: latest ? runSummaryDto(latest) : null,
          sparkline: (data.sparkline.get(a.id) ?? []).map((r) => ({
            recall: r.metrics?.recall ?? null,
            precision: r.metrics?.precision ?? null,
            grounding_pass_rate: r.metrics?.grounding_pass_rate ?? null,
          })),
        };
      }),
      recent_runs: data.recent.map(runSummaryDto),
    };
  }

  /** Boot reaper: runs left `running` by a dead process become failed/interrupted. */
  reapStaleRuns(): Promise<number> {
    return this.repo.reapStaleRunning(this.clock());
  }
}
