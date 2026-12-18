import { sql } from 'drizzle-orm';
import { pgTable, uuid, text, integer, jsonb, timestamp, doublePrecision } from 'drizzle-orm/pg-core';
import { now } from './_shared';
import { workspaces } from './core';
import { pullRequests } from './pulls';

// ============================================================ Review & findings

export const reviews = pgTable('reviews', {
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
  /** Head SHA of the diff this review analysed (git path: diffed SHA; fallback: pull_requests.files_head_sha). NULL = legacy/unknown. */
  headSha: text('head_sha'),
  createdAt: now(),
});

export const findings = pgTable('findings', {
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
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
});

export const prIntent = pgTable('pr_intent', {
  prId: uuid('pr_id')
    .primaryKey()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  intent: text('intent').notNull(),
  inScope: jsonb('in_scope').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  outOfScope: jsonb('out_of_scope').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  headSha: text('head_sha'),
  inputHash: text('input_hash'),
  riskAreas: jsonb('risk_areas').$type<Array<{ label: string; kind: string }>>().notNull().default(sql`'[]'::jsonb`),
  evidenceLevel: text('evidence_level'),
  modelConfidence: doublePrecision('model_confidence'),
  sources: jsonb('sources').$type<Array<Record<string, unknown>>>().notNull().default(sql`'[]'::jsonb`),
  provider: text('provider'),
  model: text('model'),
  costUsd: doublePrecision('cost_usd'),
  generatedAt: timestamp('generated_at', { withTimezone: true }),
});

export const prBrief = pgTable('pr_brief', {
  prId: uuid('pr_id')
    .primaryKey()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  json: jsonb('json'),
  // Brief group (written only with a successful or degraded brief; AC-32)
  briefHeadSha: text('brief_head_sha'),
  generatedAt: timestamp('generated_at', { withTimezone: true }),
  provider: text('provider'),
  model: text('model'),
  tokensIn: integer('tokens_in'),
  tokensOut: integer('tokens_out'),
  costUsd: doublePrecision('cost_usd'),
  inputFingerprint: text('input_fingerprint'),
  schemaVersion: integer('schema_version'),
  // Attempt group (lifecycle of the latest generation)
  generationId: uuid('generation_id'),
  status: text('status', { enum: ['queued', 'running', 'succeeded', 'failed'] }),
  requestedAt: timestamp('requested_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  error: text('error'),
  attemptProvider: text('attempt_provider'),
  attemptModel: text('attempt_model'),
  attemptTokensIn: integer('attempt_tokens_in'),
  attemptTokensOut: integer('attempt_tokens_out'),
});
