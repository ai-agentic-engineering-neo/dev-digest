/**
 * HTTP contracts added for M4 devdigest-mcp; usable by any client.
 */
import { z } from 'zod';
import { RunSummary } from './trace.js';
import { ReviewRecord } from './review-api.js';

/** GET /runs/:id — one run (any status) + the review it produced (null while running / on failure). */
export const RunResult = z.object({
  run: RunSummary.extend({ pr_id: z.string().nullable() }),
  review: ReviewRecord.nullable(),
});
export type RunResult = z.infer<typeof RunResult>;

export const ConventionSource = z.enum(['agent_instructions', 'skill', 'contributing', 'lint_config']);
export type ConventionSource = z.infer<typeof ConventionSource>;

export const ConventionFile = z.object({
  path: z.string(), // repo-relative, never absolute
  source: ConventionSource,
  bytes: z.number().int(), // size on disk
  content: z.string(), // possibly truncated
  truncated: z.boolean(),
});
export type ConventionFile = z.infer<typeof ConventionFile>;

/** GET /repos/:id/conventions — repo-intel samples + convention files from the clone. */
export const RepoConventions = z.object({
  repo_id: z.string(),
  full_name: z.string(),
  index: z.object({
    status: z.enum(['full', 'partial', 'degraded', 'failed']),
    degraded: z.boolean(),
    reason: z.string().nullable(),
  }),
  samples: z.array(z.string()), // top-ranked repo-relative paths
  clone_available: z.boolean(),
  files: z.array(ConventionFile),
  omitted_files: z.array(z.string()), // matched but over the file/char budget
});
export type RepoConventions = z.infer<typeof RepoConventions>;
