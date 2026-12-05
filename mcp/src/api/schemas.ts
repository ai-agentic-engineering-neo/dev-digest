// Boundary schemas for DevDigest API responses: only the fields the tools use. z.object strips unknown keys,
// so internal fields (system_prompt, clone_path, raw traces) never travel further than this file.
//
// Imported from 'zod/v4' (same module instance as 'zod' in zod@4) on purpose: tsconfig.drift.json maps the bare
// 'zod' specifier to the Zod 3 API for the shared kernel, and this file must keep resolving to Zod 4 there.
// test/api-drift.test.ts checks every schema against the shared contracts at compile time.
import { z } from 'zod/v4';

export const SEVERITIES = ['CRITICAL', 'WARNING', 'SUGGESTION'] as const;
export const Severity = z.enum(SEVERITIES);
export type Severity = z.infer<typeof Severity>;

export const FindingCategory = z.enum(['bug', 'security', 'perf', 'style', 'test']);
export const Verdict = z.enum(['request_changes', 'approve', 'comment']);
export const ConventionStatus = z.enum(['pending', 'accepted', 'rejected']);

/** Same format the tool input schemas use for `repo`. */
export const REPO_FULL_NAME_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export const Repo = z.object({
  id: z.string(),
  full_name: z.string(),
});
export type Repo = z.infer<typeof Repo>;
export const RepoList = z.array(Repo);

export const PullRef = z.object({
  id: z.string(),
  repo_id: z.string(),
  number: z.number().int(),
  title: z.string(),
});
export type PullRef = z.infer<typeof PullRef>;

/** Never includes system_prompt, output_schema or strategy. */
export const Agent = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  provider: z.string(),
  model: z.string(),
  enabled: z.boolean(),
});
export type Agent = z.infer<typeof Agent>;
export const AgentList = z.array(Agent);

export const ReviewRunTarget = z.object({
  run_id: z.string(),
  agent_id: z.string(),
  agent_name: z.string(),
  attached: z.boolean(),
});
export const ReviewRunResponse = z.object({
  pr_id: z.string(),
  runs: z.array(ReviewRunTarget),
});
export type ReviewRunResponse = z.infer<typeof ReviewRunResponse>;

/** Run lifecycle values the server writes to `agent_runs.status`. */
export const RUN_STATUSES = ['running', 'done', 'failed', 'cancelled'] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

/**
 * `status` stays a nullable string like the contract (`agent_runs.status` is nullable text): an enum here would make
 * one odd row fail the whole run list. Callers narrow it with `isRunStatus` (src/format.ts).
 */
export const RunSummary = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  status: z.string().nullable(),
  error: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
});
export type RunSummary = z.infer<typeof RunSummary>;
export const RunSummaryList = z.array(RunSummary);

export const FindingRecord = z.object({
  id: z.string(),
  severity: Severity,
  category: FindingCategory,
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  rationale: z.string(),
  suggestion: z.string().nullish(),
  dismissed_at: z.string().nullable(),
});
export type FindingRecord = z.infer<typeof FindingRecord>;

export const ReviewRecord = z.object({
  id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullish(),
  run_id: z.string().nullable(),
  kind: z.enum(['summary', 'review']),
  verdict: Verdict.nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  created_at: z.string(),
  findings: z.array(FindingRecord),
});
export type ReviewRecord = z.infer<typeof ReviewRecord>;
export const ReviewRecordList = z.array(ReviewRecord);

export const ConventionCandidate = z.object({
  rule: z.string(),
  category: z.string().nullable(),
  confidence: z.number(),
  evidence_path: z.string(),
  evidence_start_line: z.number().int().nullable(),
  evidence_snippet: z.string(),
  evidence_url: z.string().nullable(),
  status: ConventionStatus,
});
export type ConventionCandidate = z.infer<typeof ConventionCandidate>;

export const ConventionList = z.object({
  items: z.array(ConventionCandidate),
  scanned_at: z.string().nullable(),
});
export type ConventionList = z.infer<typeof ConventionList>;

/** `POST /runs/:id/cancel` (route-local response, no shared contract). */
export const CancelRunResponse = z.object({ ok: z.boolean() });

export const ApiErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
