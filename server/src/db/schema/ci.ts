import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { agents } from './agents';
import { workspaces } from './core';
import { agentRuns } from './runs';

export const ciInstallations = pgTable(
  'ci_installations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    repo: text('repo').notNull(),
    targetType: text('target_type', { enum: ['gha', 'circle', 'jenkins', 'cli'] }).notNull(),
    installedAt: timestamp('installed_at', { withTimezone: true }).defaultNow().notNull(),
    generatorVersion: integer('generator_version'),
    configHash: text('config_hash'),
    prUrl: text('pr_url'),
    state: text('state', { enum: ['pr_open', 'active', 'pr_closed'] })
      .notNull()
      .default('pr_open'),
    /** `{ post_as, triggers }` chosen at export time; reused by "Update". */
    options: jsonb('options').notNull().default({}),
    lastCheckedAt: timestamp('last_checked_at', { withTimezone: true }),
  },
  (t) => ({
    agentRepoTargetUq: uniqueIndex('ci_installations_agent_repo_target_uq').on(
      t.agentId,
      t.repo,
      t.targetType,
    ),
    wsRepoIdx: index('ci_installations_ws_repo_idx').on(t.workspaceId, t.repo),
  }),
);

export const ciRuns = pgTable(
  'ci_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ciInstallationId: uuid('ci_installation_id').references(() => ciInstallations.id, {
      onDelete: 'set null',
    }),
    agentRunId: uuid('agent_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    githubRunId: bigint('github_run_id', { mode: 'number' }).notNull(),
    repo: text('repo'),
    prNumber: integer('pr_number'),
    headSha: text('head_sha'),
    ranAt: timestamp('ran_at', { withTimezone: true }),
    status: text('status'),
    reason: text('reason'),
    verdict: text('verdict'),
    findingsCount: integer('findings_count'),
    critical: integer('critical'),
    warning: integer('warning'),
    suggestion: integer('suggestion'),
    costUsd: doublePrecision('cost_usd'),
    durationMs: integer('duration_ms'),
    githubUrl: text('github_url'),
    source: text('source'),
  },
  (t) => ({
    githubRunUq: uniqueIndex('ci_runs_github_run_uq').on(t.githubRunId),
    wsRanIdx: index('ci_runs_ws_ran_idx').on(t.workspaceId, t.ranAt.desc()),
    wsAgentRanIdx: index('ci_runs_ws_agent_ran_idx').on(t.workspaceId, t.agentId, t.ranAt.desc()),
    agentRunIdx: index('ci_runs_agent_run_idx').on(t.agentRunId),
  }),
);
