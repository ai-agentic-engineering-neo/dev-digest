import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  timestamp,
  doublePrecision,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { agents } from './agents';
import { agentRuns } from './runs';

export const ciInstallations = pgTable(
  'ci_installations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    repo: text('repo').notNull(),
    targetType: text('target_type', { enum: ['gha', 'circle', 'jenkins', 'cli'] }).notNull(),
    installedAt: timestamp('installed_at', { withTimezone: true }).defaultNow().notNull(),
    /** Slug of `.devdigest/agents/<slug>.yaml`; fixed at first install so a rename keeps one yaml. */
    manifestSlug: text('manifest_slug'),
    /** `name` written into the manifest; the CI artifact's `agent` must equal it. */
    manifestName: text('manifest_name'),
  },
  (t) => ({
    agentRepoUq: uniqueIndex('ci_installations_agent_repo_uq').on(t.agentId, t.repo),
    repoIdx: index('ci_installations_repo_idx').on(t.repo),
  }),
);

export const ciRuns = pgTable(
  'ci_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ciInstallationId: uuid('ci_installation_id').references(() => ciInstallations.id, {
      onDelete: 'set null',
    }),
    prNumber: integer('pr_number'),
    ranAt: timestamp('ran_at', { withTimezone: true }),
    status: text('status'),
    findingsCount: integer('findings_count'),
    costUsd: doublePrecision('cost_usd'),
    githubUrl: text('github_url'),
    source: text('source'),
    githubRunId: bigint('github_run_id', { mode: 'number' }),
    agentRunId: uuid('agent_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    error: text('error'),
    durationMs: integer('duration_ms'),
    critical: integer('critical'),
    warning: integer('warning'),
    suggestion: integer('suggestion'),
  },
  (t) => ({
    installationRunUq: uniqueIndex('ci_runs_installation_run_uq').on(
      t.ciInstallationId,
      t.githubRunId,
    ),
    ranAtIdx: index('ci_runs_ran_at_idx').on(t.ranAt),
  }),
);
