import { pgTable, uuid, text, integer, jsonb, timestamp, doublePrecision, index, primaryKey } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { workspaces } from './core';
import { agents } from './agents';
import { pullRequests } from './pulls';

// ============================================================ Observability

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    prId: uuid('pr_id').references(() => pullRequests.id, { onDelete: 'cascade' }),
    ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
    provider: text('provider'),
    model: text('model'),
    durationMs: integer('duration_ms'),
    tokensIn: integer('tokens_in'),
    tokensOut: integer('tokens_out'),
    /** USD cost of the run (OpenRouter usage.cost, else tokens × price); null when unknown or not done. */
    costUsd: doublePrecision('cost_usd'),
    status: text('status'),
    /** Failure reason when status='failed' (LLM/API error, timeout, quota, …). */
    error: text('error'),
    source: text('source', { enum: ['local', 'ci'] }).notNull().default('local'),
    findingsCount: integer('findings_count'),
    grounding: text('grounding'),
    /** Review score (0-100) for this run; null on failed/cancelled runs. */
    score: integer('score'),
    /** Findings that tripped the agent's gate (severity ≥ ciFailOn). */
    blockers: integer('blockers'),
  },
  (t) => ({
    prRanIdx: index('agent_runs_pr_ran_idx').on(t.prId, t.ranAt.desc()),
    agentRanIdx: index('agent_runs_agent_ran_idx').on(t.agentId, t.ranAt.desc()),
    runningIdx: index('agent_runs_running_idx').on(t.status).where(sql`${t.status} = 'running'`),
  }),
);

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
  },
  (t) => ({
    prRanIdx: index('multi_agent_runs_pr_ran_idx').on(t.prId, t.ranAt.desc()),
  }),
);

/** One column of a multi-run: the agent run it started, in request order. */
export const multiAgentRunAgents = pgTable(
  'multi_agent_run_agents',
  {
    multiAgentRunId: uuid('multi_agent_run_id')
      .notNull()
      .references(() => multiAgentRuns.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    /** No FK: a snapshot that survives `DELETE /runs/:id`. */
    runId: uuid('run_id').notNull(),
    /** No FK: survives agent deletion. */
    agentId: uuid('agent_id').notNull(),
    agentName: text('agent_name').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.multiAgentRunId, t.position] }),
    runIdx: index('multi_agent_run_agents_run_idx').on(t.runId),
  }),
);
