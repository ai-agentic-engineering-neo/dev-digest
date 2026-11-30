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
  check,
} from 'drizzle-orm/pg-core';
import type { IntentCallTrace, IntentSource } from '@devdigest/shared';
import { now } from './_shared';
import { workspaces } from './core';
import { pullRequests } from './pulls';

// ============================================================ Review & findings

export const reviews = pgTable(
  'reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    prId: uuid('pr_id')
      .notNull()
      .references(() => pullRequests.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id'),
    /** The agent_run that produced this review (links the timeline run ↔ review). */
    runId: uuid('run_id'),
    kind: text('kind', { enum: ['summary', 'review'] }).notNull(),
    verdict: text('verdict'),
    summary: text('summary'),
    score: integer('score'),
    model: text('model'),
    createdAt: now(),
  },
  (t) => ({
    // latest review per PR and kind (PR list, PR detail)
    prIdx: index('reviews_pr_kind_created_idx').on(t.prId, t.kind, t.createdAt),
  }),
);

export const findings = pgTable(
  'findings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => reviews.id, { onDelete: 'cascade' }),
    file: text('file').notNull(),
    startLine: integer('start_line').notNull(),
    endLine: integer('end_line').notNull(),
    severity: text('severity').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    rationale: text('rationale').notNull(),
    suggestion: text('suggestion'),
    confidence: doublePrecision('confidence').notNull(),
    kind: text('kind').notNull().default('finding'),
    trifectaComponents: jsonb('trifecta_components').$type<string[]>(),
    /** In/out of the PR's derived intent (M3); null = no intent or not tagged. */
    scope: text('scope', { enum: ['in', 'out'] }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
  },
  (t) => ({
    // findings of a review, and per-severity counts on the PR list
    reviewIdx: index('findings_review_severity_idx').on(t.reviewId, t.severity),
    scopeCheck: check('findings_scope_check', sql`${t.scope} is null or ${t.scope} in ('in', 'out')`),
  }),
);

/**
 * Derived intent per PR (one row, replaced on re-derive). `intent` is the
 * contract's `summary` (column name kept, D-C); `head_sha` is the PR head the
 * intent was derived for ('' on rows stored before M3).
 */
export const prIntent = pgTable(
  'pr_intent',
  {
    prId: uuid('pr_id')
      .primaryKey()
      .references(() => pullRequests.id, { onDelete: 'cascade' }),
    intent: text('intent').notNull(),
    inScope: jsonb('in_scope').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    outOfScope: jsonb('out_of_scope').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    headSha: text('head_sha').notNull().default(''),
    confidence: text('confidence', { enum: ['high', 'medium', 'low'] }).notNull().default('low'),
    sources: jsonb('sources').$type<IntentSource[]>().notNull().default(sql`'[]'::jsonb`),
    missingContext: jsonb('missing_context').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    provider: text('provider'),
    model: text('model'),
    derivedAt: timestamp('derived_at', { withTimezone: true }).defaultNow().notNull(),
    /** Classifier call record (IntentCallTrace); no prompt text. */
    trace: jsonb('trace').$type<IntentCallTrace>(),
  },
  (t) => ({
    confidenceCheck: check(
      'pr_intent_confidence_check',
      sql`${t.confidence} in ('high', 'medium', 'low')`,
    ),
  }),
);

export const prBrief = pgTable('pr_brief', {
  prId: uuid('pr_id')
    .primaryKey()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  json: jsonb('json').notNull(),
});
