import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { workspaces } from './core';
import { pullRequests } from './pulls';

// ============================================================ Eval / Conformance / Compose

export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ownerKind: text('owner_kind', { enum: ['skill', 'agent'] }).notNull(),
    ownerId: uuid('owner_id').notNull(),
    name: text('name').notNull(),
    kind: text('kind', { enum: ['must_find', 'must_not_flag'] })
      .notNull()
      .default('must_find'),
    status: text('status', { enum: ['draft', 'active'] })
      .notNull()
      .default('active'),
    version: integer('version').notNull().default(1),
    // No FK: findings can be deleted; the case keeps its frozen copy.
    sourceFindingId: uuid('source_finding_id'),
    inputDiff: text('input_diff'),
    inputFiles: jsonb('input_files'),
    inputMeta: jsonb('input_meta'),
    expectedOutput: jsonb('expected_output'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    ownerIdx: index('eval_cases_owner_idx').on(t.workspaceId, t.ownerKind, t.ownerId),
    sourceFindingUq: uniqueIndex('eval_cases_source_finding_uq').on(t.sourceFindingId),
  }),
);

export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    // No FK, like eval_cases.owner_id: history outlives the agent row.
    agentId: uuid('agent_id').notNull(),
    scope: text('scope', { enum: ['suite', 'case', 'sensitivity'] }).notNull(),
    label: text('label'),
    status: text('status', { enum: ['running', 'done', 'failed'] })
      .notNull()
      .default('running'),
    error: text('error'),
    ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    agentVersion: integer('agent_version').notNull(),
    datasetVersion: text('dataset_version').notNull(),
    configSnapshot: jsonb('config_snapshot').notNull(),
    caseCount: integer('case_count').notNull(),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    groundingPassRate: doublePrecision('grounding_pass_rate'),
    invalidCitations: integer('invalid_citations'),
    unlabeledCount: integer('unlabeled_count'),
    casesPassed: integer('cases_passed'),
    casesScored: integer('cases_scored'),
    casesErrored: integer('cases_errored'),
    durationMs: integer('duration_ms'),
    costUsd: doublePrecision('cost_usd'),
  },
  (t) => ({
    agentRanIdx: index('eval_runs_agent_ran_idx').on(t.agentId, t.ranAt.desc()),
    wsRanIdx: index('eval_runs_ws_ran_idx').on(t.workspaceId, t.ranAt.desc()),
    oneRunning: uniqueIndex('eval_runs_one_running_per_agent')
      .on(t.agentId)
      .where(sql`${t.status} = 'running'`),
  }),
);

export const evalRunResults = pgTable(
  'eval_run_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    // No FK: the case may be deleted; the snapshot below is the record.
    caseId: uuid('case_id').notNull(),
    position: integer('position').notNull(),
    caseVersion: integer('case_version').notNull(),
    caseSnapshot: jsonb('case_snapshot').notNull(),
    status: text('status', { enum: ['pending', 'pass', 'fail', 'error'] })
      .notNull()
      .default('pending'),
    error: text('error'),
    predictions: jsonb('predictions'),
    dropped: jsonb('dropped'),
    matched: jsonb('matched'),
    expectedCount: integer('expected_count').notNull(),
    predictedCount: integer('predicted_count'),
    costUsd: doublePrecision('cost_usd'),
    durationMs: integer('duration_ms'),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => ({
    runPositionUq: uniqueIndex('eval_run_results_run_position_uq').on(t.runId, t.position),
    caseIdx: index('eval_run_results_case_idx').on(t.caseId, t.finishedAt.desc()),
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
