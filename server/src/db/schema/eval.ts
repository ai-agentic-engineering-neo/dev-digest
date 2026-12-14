import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  doublePrecision,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/pg-core';
import type { EvalExpectation, EvalPrMeta } from '@devdigest/shared';
import { now } from './_shared';
import { workspaces } from './core';
import { pullRequests } from './pulls';
import { agents } from './agents';
import { skills } from './skills';
import { findings } from './reviews';

// ============================================================ Eval / Conformance / Compose

export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['skill', 'agent'] })
      .notNull()
      .default('agent'),
    /** Set for agent-owned cases only; `skillId` for skill-owned ones (see the CHECK below). */
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    status: text('status', { enum: ['draft', 'confirmed'] })
      .notNull()
      .default('draft'),
    inputDiff: text('input_diff').notNull(),
    inputFiles: jsonb('input_files').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    inputMeta: jsonb('input_meta').$type<EvalPrMeta>().notNull(),
    expectedOutput: jsonb('expected_output').$type<EvalExpectation[]>().notNull(),
    notes: text('notes'),
    sourceFindingId: uuid('source_finding_id').references(() => findings.id, {
      onDelete: 'set null',
    }),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    agentNameUq: uniqueIndex('eval_cases_agent_name_uq').on(t.agentId, t.name),
    sourceFindingUq: uniqueIndex('eval_cases_source_finding_uq').on(t.sourceFindingId),
    agentStatusIdx: index('eval_cases_agent_status_idx').on(t.agentId, t.status),
    skillNameUq: uniqueIndex('eval_cases_skill_name_uq').on(t.skillId, t.name),
    skillStatusIdx: index('eval_cases_skill_status_idx').on(t.skillId, t.status),
    ownerCk: check(
      'eval_cases_owner_ck',
      sql`(${t.ownerKind} = 'agent' AND ${t.agentId} IS NOT NULL AND ${t.skillId} IS NULL) OR (${t.ownerKind} = 'skill' AND ${t.skillId} IS NOT NULL AND ${t.agentId} IS NULL)`,
    ),
  }),
);

/** Per-agent dataset version: +1 whenever the set/content of confirmed cases changes. */
export const evalDatasets = pgTable('eval_datasets', {
  agentId: uuid('agent_id')
    .primaryKey()
    .references(() => agents.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(0),
});

/** Per-skill dataset version (same semantics as `eval_datasets`, keyed by skill). */
export const evalSkillDatasets = pgTable('eval_skill_datasets', {
  skillId: uuid('skill_id')
    .primaryKey()
    .references(() => skills.id, { onDelete: 'cascade' }),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(0),
});

export interface EvalRunSnapshot {
  system_prompt: string;
  skills: { id: string; name: string; description: string; version: number; body: string }[];
  cases: {
    case_id: string;
    name: string;
    input_diff: string;
    pr_meta: EvalPrMeta;
    expectations: EvalExpectation[];
  }[];
  /** Skill runs only: the host agent as frozen at start. */
  host?: { id: string; name: string; version: number };
}

export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['agent', 'skill'] })
      .notNull()
      .default('agent'),
    /** Agent runs only. */
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
    /** Skill runs only. */
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'cascade' }),
    /** Skill runs only; the live host, nulled when the agent is deleted (frozen copy is in `snapshot.host`). */
    hostAgentId: uuid('host_agent_id').references(() => agents.id, { onDelete: 'set null' }),
    status: text('status', {
      enum: ['running', 'succeeded', 'partial', 'failed', 'cancelled'],
    }).notNull(),
    reason: text('reason'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    trials: integer('trials').notNull().default(1),
    datasetVersion: integer('dataset_version').notNull(),
    caseCount: integer('case_count').notNull(),
    agentVersion: integer('agent_version').notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    strategy: text('strategy').notNull(),
    snapshot: jsonb('snapshot').$type<EvalRunSnapshot>().notNull(),
    progressCompleted: integer('progress_completed').notNull().default(0),
    progressTotal: integer('progress_total').notNull().default(0),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    groundingPassRate: doublePrecision('grounding_pass_rate'),
    casesPassed: integer('cases_passed').notNull().default(0),
    casesScored: integer('cases_scored').notNull().default(0),
    invalidCitations: integer('invalid_citations').notNull().default(0),
    unlabelledFindings: integer('unlabelled_findings').notNull().default(0),
    costUsd: doublePrecision('cost_usd'),
    costPartial: boolean('cost_partial').notNull().default(false),
  },
  (t) => ({
    oneRunningPerAgent: uniqueIndex('eval_runs_one_running_uq')
      .on(t.agentId)
      .where(sql`${t.status} = 'running'`),
    agentStartedIdx: index('eval_runs_agent_started_idx').on(t.agentId, t.startedAt.desc()),
    wsStartedIdx: index('eval_runs_ws_started_idx').on(t.workspaceId, t.startedAt.desc()),
    oneRunningPerSkill: uniqueIndex('eval_runs_one_running_skill_uq')
      .on(t.skillId)
      .where(sql`${t.status} = 'running'`),
    skillStartedIdx: index('eval_runs_skill_started_idx').on(t.skillId, t.startedAt.desc()),
    hostAgentIdx: index('eval_runs_host_agent_idx').on(t.hostAgentId),
    ownerCk: check(
      'eval_runs_owner_ck',
      sql`(${t.ownerKind} = 'agent' AND ${t.agentId} IS NOT NULL AND ${t.skillId} IS NULL AND ${t.hostAgentId} IS NULL) OR (${t.ownerKind} = 'skill' AND ${t.skillId} IS NOT NULL AND ${t.agentId} IS NULL)`,
    ),
  }),
);

export interface EvalResultFinding {
  file: string;
  start_line: number;
  end_line: number;
  severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
  category: string;
  title: string;
}

export const evalRunResults = pgTable(
  'eval_run_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    /** No FK: the run keeps its frozen copy even after the case is deleted. */
    caseId: uuid('case_id').notNull(),
    caseName: text('case_name').notNull(),
    trial: integer('trial').notNull(),
    status: text('status', { enum: ['passed', 'failed', 'errored'] }).notNull(),
    error: text('error'),
    findings: jsonb('findings').$type<EvalResultFinding[]>().notNull().default(sql`'[]'::jsonb`),
    groundedCount: integer('grounded_count').notNull().default(0),
    droppedCount: integer('dropped_count').notNull().default(0),
    outcomes: jsonb('outcomes').$type<unknown[]>().notNull().default(sql`'[]'::jsonb`),
    durationMs: integer('duration_ms').notNull().default(0),
    costUsd: doublePrecision('cost_usd'),
  },
  (t) => ({
    runIdx: index('eval_run_results_run_idx').on(t.runId),
  }),
);

export const conformanceChecks = pgTable('conformance_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  specId: text('spec_id').notNull(),
  completenessPct: doublePrecision('completeness_pct'),
  items: jsonb('items'),
});

export const composedReviews = pgTable('composed_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  verdict: text('verdict'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  githubReviewId: text('github_review_id'),
});
