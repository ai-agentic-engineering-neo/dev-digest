/** Pure record → contract DTO mappers for the eval module. */
import type {
  EvalCase,
  EvalCaseLastResult,
  EvalRunSummary,
  EvalTrendPoint,
  SkillEvalRunSummary,
} from '@devdigest/shared';
import type { CaseLastResult, EvalCaseRecord, RunRecord, SkillRunRecord } from './types.js';

export function lastResultDto(r: CaseLastResult | undefined): EvalCaseLastResult | null {
  return r
    ? {
        run_id: r.runId,
        status: r.status,
        trials_passed: r.trialsPassed,
        trials_total: r.trialsTotal,
        expected_count: r.expectedCount,
        found_count: r.foundCount,
      }
    : null;
}

export function caseDto(c: EvalCaseRecord, last: CaseLastResult | undefined): EvalCase {
  return {
    id: c.id,
    agent_id: c.agentId,
    skill_id: c.skillId,
    name: c.name,
    status: c.status,
    input_diff: c.inputDiff,
    input_files: c.inputFiles,
    pr_meta: c.prMeta,
    expectations: c.expectations as EvalCase['expectations'],
    source_finding_id: c.sourceFindingId,
    notes: c.notes,
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt.toISOString(),
    last_result: lastResultDto(last),
  };
}

export function runSummaryDto(r: RunRecord): EvalRunSummary {
  return {
    id: r.id,
    agent_id: r.agentId,
    agent_name: r.agentName,
    status: r.status,
    reason: r.reason as EvalRunSummary['reason'],
    started_at: r.startedAt.toISOString(),
    finished_at: r.finishedAt?.toISOString() ?? null,
    duration_ms: r.finishedAt ? r.finishedAt.getTime() - r.startedAt.getTime() : null,
    agent_version: r.agentVersion,
    provider: r.provider,
    model: r.model,
    strategy: r.strategy,
    skills: r.skills,
    dataset_version: r.datasetVersion,
    case_count: r.caseCount,
    trials: r.trials,
    progress: { completed: r.progressCompleted, total: r.progressTotal },
    metrics: r.metrics,
    cost_usd: r.costUsd,
    cost_partial: r.costPartial,
  };
}

export function skillRunSummaryDto(r: SkillRunRecord): SkillEvalRunSummary {
  return { ...runSummaryDto(r), skill: r.skill, host_deleted: r.hostDeleted };
}

export function trendPointDto(r: RunRecord): EvalTrendPoint {
  return {
    run_id: r.id,
    ran_at: r.startedAt.toISOString(),
    recall: r.metrics?.recall ?? null,
    precision: r.metrics?.precision ?? null,
    grounding_pass_rate: r.metrics?.grounding_pass_rate ?? null,
    cases_passed: r.metrics?.cases_passed ?? 0,
    cases_scored: r.metrics?.cases_scored ?? 0,
    model: r.model,
    agent_version: r.agentVersion,
    dataset_version: r.datasetVersion,
    skills: r.skills,
    cost_usd: r.costUsd,
    trials: r.trials,
  };
}

/** New − old in percentage points (2 decimals); null when either side has no value. */
export function deltaPoints(a: number | null, b: number | null): number | null {
  return a === null || b === null ? null : Math.round((b - a) * 10000) / 100;
}
