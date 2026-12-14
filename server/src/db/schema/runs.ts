import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  doublePrecision,
  boolean,
  primaryKey,
  index,
  unique,
} from 'drizzle-orm/pg-core';
import { workspaces } from './core';
import { agents } from './agents';
import { pullRequests } from './pulls';

// ============================================================ Observability

export const agentRuns = pgTable('agent_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  prId: uuid('pr_id').references(() => pullRequests.id, { onDelete: 'set null' }),
  ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
  provider: text('provider'),
  model: text('model'),
  durationMs: integer('duration_ms'),
  tokensIn: integer('tokens_in'),
  tokensOut: integer('tokens_out'),
  /** USD cost of the run; null = unknown (old runs, failed runs, unpriced model). */
  costUsd: doublePrecision('cost_usd'),
  /** queued | running | done | failed | cancelled (text: the set evolves). */
  status: text('status'),
  /** When the run left the queue; null while queued. */
  startedAt: timestamp('started_at', { withTimezone: true }),
  /** When the run reached an end state; null while queued/running. */
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  /** Failure reason when status='failed' (LLM/API error, timeout, quota, …). */
  error: text('error'),
  source: text('source', { enum: ['local', 'ci'] }).notNull().default('local'),
  findingsCount: integer('findings_count'),
  grounding: text('grounding'),
  /** Review score (0-100) for this run; null on failed/cancelled runs. */
  score: integer('score'),
  /** Findings that tripped the agent's gate (severity ≥ ciFailOn). */
  blockers: integer('blockers'),
});

/** Whole trace of one run as a SINGLE jsonb document. */
export const runTraces = pgTable('run_traces', {
  runId: uuid('run_id')
    .primaryKey()
    .references(() => agentRuns.id, { onDelete: 'cascade' }),
  trace: jsonb('trace').notNull(),
});

export const multiAgentRuns = pgTable(
  'multi_agent_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    prId: uuid('pr_id')
      .notNull()
      .references(() => pullRequests.id, { onDelete: 'cascade' }),
    ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
    /** True when the repository was not (fully) indexed at start: diff-only review. */
    diffOnly: boolean('diff_only').notNull().default(false),
  },
  (t) => ({ prRanAtIdx: index('multi_agent_runs_pr_ran_at_idx').on(t.prId, t.ranAt) }),
);

/**
 * Links a multi-agent run to its agent runs, in selection order. `agent_name`
 * is copied at start so a column keeps its name after the agent is deleted.
 */
export const multiAgentRunAgents = pgTable(
  'multi_agent_run_agents',
  {
    multiAgentRunId: uuid('multi_agent_run_id')
      .notNull()
      .references(() => multiAgentRuns.id, { onDelete: 'cascade' }),
    agentRunId: uuid('agent_run_id')
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    agentName: text('agent_name').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.multiAgentRunId, t.agentRunId] }),
    positionUnique: unique('multi_agent_run_agents_position_unq').on(t.multiAgentRunId, t.position),
    agentRunIdx: index('multi_agent_run_agents_agent_run_idx').on(t.agentRunId),
  }),
);
