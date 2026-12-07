import { z } from 'zod';

// Own zod schemas for the API fields this adapter reads. Deliberately NOT imported
// from @devdigest/shared: the adapter talks to the API over HTTP only.

export const AgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(''),
  provider: z.string(),
  model: z.string(),
  enabled: z.boolean(),
  ci_fail_on: z.enum(['never', 'critical', 'warning', 'any']).default('critical'),
});
export type ApiAgent = z.infer<typeof AgentSchema>;

export const RepoSchema = z.object({
  id: z.string(),
  full_name: z.string(),
});
export type ApiRepo = z.infer<typeof RepoSchema>;

export const PrMetaSchema = z.object({
  id: z.string().nullish(),
  number: z.number().int(),
  title: z.string().optional(),
});
export type ApiPrMeta = z.infer<typeof PrMetaSchema>;

export const RunSummarySchema = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  status: z.string().nullable(),
  error: z.string().nullable(),
  blockers: z.number().int().nullable(),
  ran_at: z.string().nullable().optional(),
});
export type ApiRunSummary = z.infer<typeof RunSummarySchema>;

export const ReviewFindingSchema = z.object({
  severity: z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']),
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  rationale: z.string(),
  confidence: z.number(),
});
export type ApiFinding = z.infer<typeof ReviewFindingSchema>;

export const ReviewSchema = z.object({
  id: z.string(),
  agent_id: z.string().nullable(),
  run_id: z.string().nullable(),
  agent_name: z.string().nullish(),
  kind: z.enum(['summary', 'review']),
  verdict: z.string().nullable(),
  summary: z.string().nullable(),
  score: z.number().nullable(),
  created_at: z.string(),
  findings: z.array(ReviewFindingSchema),
});
export type ApiReview = z.infer<typeof ReviewSchema>;

export const StartReviewSchema = z.object({
  runs: z.array(
    z.object({ run_id: z.string(), agent_id: z.string(), agent_name: z.string() }),
  ),
});

export const ConventionSchema = z.object({
  rule: z.string(),
  category: z.string(),
  evidence_path: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  confidence: z.number(),
  status: z.enum(['pending', 'accepted', 'rejected']),
});
export type ApiConvention = z.infer<typeof ConventionSchema>;

export const ConventionListSchema = z.object({
  items: z.array(ConventionSchema),
  scan: z.object({ scanned_at: z.string() }).nullable(),
});
export type ApiConventionList = z.infer<typeof ConventionListSchema>;

// GET /pulls/:id/blast (the blast radius of a PR, read from the prebuilt code index).
export const BlastSchema = z.object({
  changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
  downstream: z.array(
    z.object({
      symbol: z.string(),
      callers: z.array(z.object({ name: z.string(), file: z.string(), line: z.number().int() })),
      endpoints_affected: z.array(z.string()),
      crons_affected: z.array(z.string()),
      rank: z.number().optional(),
    }),
  ),
  summary: z.string(),
  degraded: z.boolean().default(false),
  reason: z.string().optional(),
  indexed_sha: z.string().nullish(),
});
export type ApiBlast = z.infer<typeof BlastSchema>;
