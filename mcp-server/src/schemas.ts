/**
 * MCP-facing tool schemas: compact projections, not API contracts. Built with
 * this package's `zod` only (the SDK converts them to JSON Schema); enum values
 * are taken from the shared contracts so no value list is duplicated.
 */
import { BlastDegradedReason, FindingCategory, Severity, Verdict } from '@devdigest/shared';
import { z } from 'zod';

const SEVERITIES = Severity.options as [Severity, ...Severity[]];
const VERDICTS = Verdict.options as [Verdict, ...Verdict[]];
const BLAST_REASONS = BlastDegradedReason.options as [BlastDegradedReason, ...BlastDegradedReason[]];
const CATEGORIES = FindingCategory.options as [FindingCategory, ...FindingCategory[]];

// ---- inputs (flat primitives) ----
export const RepoArg = z
  .string()
  .regex(/^[\w.-]+\/[\w.-]+$/, 'expected "owner/name"')
  .describe('GitHub repo as "owner/name", as imported in DevDigest');
export const PrArg = z.number().int().positive().describe('Pull request number, e.g. 3');
export const AgentArg = z
  .string()
  .min(1)
  .max(200)
  .describe('DevDigest reviewer agent name (case-insensitive) or id, from devdigest_list_agents');
export const RunIdArg = z
  .string()
  .uuid()
  .optional()
  .describe('A run_id returned by devdigest_run_agent_on_pr; omit for the latest reviews');
export const SeverityArg = z.enum(SEVERITIES).optional().describe('Only findings of this severity');
export const CategoryArg = z.string().max(100).optional().describe('Only conventions of this category');
export const LimitArg = z.number().int().min(1).max(50).default(10).describe('Findings per review (1–50)');
export const OffsetArg = z.number().int().min(0).default(0).describe('Skip this many findings per review');

// ---- outputs ----
export const CompactFinding = z.object({
  severity: z.enum(SEVERITIES),
  category: z.enum(CATEGORIES),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  rationale: z.string(),
  suggestion: z.string().optional(),
});
export type CompactFinding = z.infer<typeof CompactFinding>;

export const Counts = z.object({
  CRITICAL: z.number().int(),
  WARNING: z.number().int(),
  SUGGESTION: z.number().int(),
});
export type Counts = z.infer<typeof Counts>;

export const ReviewSummary = z.object({
  run_id: z.string().nullable(),
  agent: z.string(),
  verdict: z.enum(VERDICTS).nullable(),
  score: z.number().int().nullable(),
  counts: Counts,
  findings: z.array(CompactFinding),
  total: z.number().int(),
  next_offset: z.number().int().nullable(),
});
export type ReviewSummary = z.infer<typeof ReviewSummary>;

export const ListAgentsOutput = z.object({
  agents: z.array(
    z.object({ id: z.string(), name: z.string(), description: z.string(), enabled: z.boolean(), model: z.string() }),
  ),
});
export type ListAgentsOutput = z.infer<typeof ListAgentsOutput>;

export const RunAgentOutput = z.object({
  run_id: z.string(),
  repo: z.string(),
  pr: z.number().int(),
  agent: z.string(),
  status: z.enum(['done', 'running']),
  verdict: z.enum(VERDICTS).nullable(),
  score: z.number().int().nullable(),
  counts: Counts,
  findings: z.array(CompactFinding),
  total: z.number().int(),
  next_offset: z.number().int().nullable(),
});
export type RunAgentOutput = z.infer<typeof RunAgentOutput>;

export const GetFindingsOutput = z.object({
  repo: z.string(),
  pr: z.number().int(),
  reviews: z.array(ReviewSummary),
  pending_run: z.object({ run_id: z.string(), status: z.literal('running') }).optional(),
});
export type GetFindingsOutput = z.infer<typeof GetFindingsOutput>;

export const GetConventionsOutput = z.object({
  repo: z.string(),
  conventions: z.array(
    z.object({
      category: z.string().nullable(),
      rule: z.string(),
      evidence_path: z.string(),
      evidence_start_line: z.number().int().nullable(),
    }),
  ),
  last_scan_at: z.string().nullable(),
});
export type GetConventionsOutput = z.infer<typeof GetConventionsOutput>;

/** The blast-radius tool's output: mirrors `BlastRadius` in `@devdigest/shared` (keep in sync) plus `repo` and `pr`. */
export const BlastRadiusOutput = z.object({
  repo: z.string(),
  pr: z.number().int(),
  changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
  downstream: z.array(
    z.object({
      symbol: z.string(),
      callers: z.array(z.object({ name: z.string(), file: z.string(), line: z.number().int() })),
      endpoints_affected: z.array(z.string()),
      crons_affected: z.array(z.string()),
    }),
  ),
  summary: z.string(),
  degraded: z.boolean().optional(),
  reason: z.enum(BLAST_REASONS).optional(),
  caller_limit: z.number().int().positive().optional(),
});
export type BlastRadiusOutput = z.infer<typeof BlastRadiusOutput>;
