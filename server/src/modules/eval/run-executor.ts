import { reviewPullRequest } from '@devdigest/reviewer-core';
import type { LLMProvider, Provider } from '@devdigest/shared';
import { parseUnifiedDiff } from '../../adapters/git/diff-parser.js';
import { ConfigError } from '../../platform/errors.js';
import type { EvalRunStore } from './ports.js';
import { aggregateRun, scoreExecution, type ExecutionInput } from './scoring.js';
import { evalTaskLine, formatFrozenSkills } from './helpers.js';
import type { FrozenRun, ResultRecord } from './types.js';

class EvalCancelledError extends Error {
  constructor() {
    super('Eval run cancelled');
  }
}

type Logger = { error: (obj: unknown, msg?: string) => void };

/**
 * Executes frozen eval runs. Cases run sequentially, each reviewed ONLY from
 * the frozen diff, PR meta, system prompt, model/strategy and skill bodies
 * (no memory, repo-intel, callers, repo map or project context).
 */
export class EvalRunExecutor {
  constructor(
    private store: EvalRunStore,
    private llmFor: (provider: Provider) => Promise<LLMProvider>,
    private clock: () => Date,
    private logger?: Logger,
  ) {}

  /** Run several started runs one after another; a cancelled run is skipped. */
  async executeChain(runIds: string[]): Promise<void> {
    for (const id of runIds) {
      try {
        await this.execute(id);
      } catch (err) {
        this.logger?.error({ err: (err as Error).message, runId: id }, 'eval run crashed');
      }
    }
  }

  async execute(runId: string): Promise<void> {
    const run = await this.store.getRun(runId);
    if (!run || run.status !== 'running') return; // cancelled before it started

    let llm: LLMProvider;
    try {
      llm = await this.llmFor(run.provider);
    } catch (err) {
      if (err instanceof ConfigError) {
        await this.store.finish(runId, {
          status: 'failed',
          reason: 'missing_api_key',
          metrics: null,
          costUsd: null,
          costPartial: false,
          finishedAt: this.clock(),
        });
        return;
      }
      throw err;
    }

    try {
      await this.runCases(run, llm);
    } catch (err) {
      await this.store.finish(runId, {
        status: 'failed',
        reason: 'interrupted',
        metrics: null,
        costUsd: null,
        costPartial: false,
        finishedAt: this.clock(),
      });
      throw err;
    }
  }

  private async runCases(run: FrozenRun, llm: LLMProvider): Promise<void> {
    const { snapshot } = run;
    const executions: ExecutionInput[] = [];
    const costs: (number | null)[] = [];
    let completed = 0;
    let cancelled = false;
    const skills = formatFrozenSkills(snapshot.skills);

    outer: for (const c of snapshot.cases) {
      for (let trial = 1; trial <= run.trials; trial++) {
        if (await this.store.isCancelled(run.id)) {
          cancelled = true;
          break outer;
        }
        const started = this.clock();
        let rec: ResultRecord;
        try {
          const outcome = await reviewPullRequest({
            systemPrompt: snapshot.system_prompt,
            model: run.model,
            diff: parseUnifiedDiff(c.input_diff),
            llm,
            strategy: run.strategy as 'auto' | 'single-pass' | 'map-reduce',
            ...(skills.length > 0 ? { skills } : {}),
            ...(c.pr_meta.description ? { prDescription: c.pr_meta.description } : {}),
            task: evalTaskLine(c.pr_meta.title),
            checkCancelled: () => {
              if (cancelled) throw new EvalCancelledError();
            },
          });
          const grounded = outcome.review.findings;
          const score = scoreExecution(c.expectations, grounded, outcome.dropped.length);
          executions.push({ caseId: c.case_id, trial, errored: false, score });
          costs.push(outcome.costUsd);
          rec = {
            caseId: c.case_id,
            caseName: c.name,
            trial,
            status: score.passed ? 'passed' : 'failed',
            error: null,
            findings: grounded.map((f) => ({
              file: f.file,
              start_line: f.start_line,
              end_line: f.end_line,
              severity: f.severity,
              category: f.category,
              title: f.title,
            })),
            groundedCount: score.grounded,
            droppedCount: score.invalidCitations,
            outcomes: score.outcomes,
            durationMs: this.clock().getTime() - started.getTime(),
            costUsd: outcome.costUsd,
          };
        } catch (err) {
          if (err instanceof EvalCancelledError) {
            cancelled = true;
            break outer;
          }
          executions.push({ caseId: c.case_id, trial, errored: true });
          costs.push(null);
          rec = {
            caseId: c.case_id,
            caseName: c.name,
            trial,
            status: 'errored',
            error: (err as Error).message,
            findings: [],
            groundedCount: 0,
            droppedCount: 0,
            outcomes: [],
            durationMs: this.clock().getTime() - started.getTime(),
            costUsd: null,
          };
        }
        await this.store.saveResult(run.id, rec);
        completed++;
        await this.store.setProgress(run.id, completed);
      }
    }

    const known = costs.filter((x): x is number => x !== null);
    const erroredCount = executions.filter((e) => e.errored).length;
    const metrics = executions.length > 0 ? aggregateRun(executions).metrics : null;
    const base = {
      metrics,
      costUsd: known.length > 0 ? known.reduce((a, b) => a + b, 0) : null,
      costPartial: costs.some((x) => x === null),
      finishedAt: this.clock(),
    };
    if (cancelled) {
      await this.store.finish(run.id, { ...base, status: 'cancelled', reason: 'cancelled_by_user' });
    } else if (executions.length > 0 && erroredCount === executions.length) {
      await this.store.finish(run.id, { ...base, status: 'failed', reason: 'all_errored' });
    } else if (erroredCount > 0) {
      await this.store.finish(run.id, { ...base, status: 'partial', reason: null });
    } else {
      await this.store.finish(run.id, { ...base, status: 'succeeded', reason: null });
    }
  }
}
