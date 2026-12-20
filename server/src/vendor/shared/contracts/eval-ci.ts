import { z } from 'zod';
import { Verdict, Finding } from './findings.js';
import { Conformance, Provider, CiFailOn } from './knowledge.js';

/**
 * A4 — Eval / CI / Compose / Conformance API contracts (L06).
 *
 * These EXTEND the barrel; they do not modify existing contract files. The base
 * `Conformance` lives in `knowledge.ts`; here we add the *API-facing*
 * request/response shapes (records persisted in `composed_reviews`,
 * `ci_installations`, `ci_runs`, `conformance_checks`). Eval shapes live in `eval.ts`.
 */

// ===========================================================================
// Compose Review
// ===========================================================================

export const ComposeReviewInput = z.object({
  /** Finding ids to fold into the draft (optional — body may be hand-written). */
  finding_ids: z.array(z.string()).default([]),
  /** Editable markdown body. If omitted, the server composes one from findings. */
  body: z.string().nullish(),
  verdict: Verdict.default('comment'),
  /** When true, attach selected findings as inline comments (path+line+body). */
  inline_comments: z.boolean().default(false),
});
export type ComposeReviewInput = z.infer<typeof ComposeReviewInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type ComposeReviewInputBody = z.input<typeof ComposeReviewInput>;

/** A persisted composed review (mirrors the `composed_reviews` row). */
export const ComposedReview = z.object({
  id: z.string(),
  pr_id: z.string(),
  body: z.string(),
  verdict: Verdict.nullable(),
  posted_at: z.string().nullable(),
  github_review_id: z.string().nullable(),
});
export type ComposedReview = z.infer<typeof ComposedReview>;

/** A preview (no GitHub side-effect) of what would be posted. */
export const ComposeReviewPreview = z.object({
  body: z.string(),
  verdict: Verdict,
  inline_comments: z.array(
    z.object({ path: z.string(), line: z.number().int(), body: z.string() }),
  ),
});
export type ComposeReviewPreview = z.infer<typeof ComposeReviewPreview>;

// ===========================================================================
// Export-to-CI + CI Runs
// ===========================================================================

export const CiTarget = z.enum(['gha', 'circle', 'jenkins', 'cli']);
export type CiTarget = z.infer<typeof CiTarget>;

export const CiTrigger = z.enum(['opened', 'synchronize', 'reopened']);
export type CiTrigger = z.infer<typeof CiTrigger>;

export const CiPostAs = z.enum(['github_review', 'pr_comment', 'none']);
export type CiPostAs = z.infer<typeof CiPostAs>;

/** One generated file in the CI bundle (path + editable contents). */
export const CiFile = z.object({
  path: z.string(),
  contents: z.string(),
  editable: z.boolean().default(true),
  size_bytes: z.number().int().nullish(),
});
export type CiFile = z.infer<typeof CiFile>;

/**
 * AgentManifest — the agent contract shared by the studio and the CI runner.
 *
 * The studio (`CiService.agentYaml`) WRITES this shape to
 * `.devdigest/agents/<slug>.yaml`; the agent-runner READS it. Keeping one Zod
 * schema for both ends guarantees the formats never drift. `skills` are slugs
 * resolved to `.devdigest/skills/<slug>.md`.
 */
export const AgentManifest = z.object({
  name: z.string().min(1),
  provider: Provider.default('openrouter'),
  model: z.string().min(1),
  system_prompt: z.string(),
  // Tolerate both a missing key and an explicit `null` (YAML `skills:` with no
  // value parses to null, which `.default([])` does NOT catch) — normalize both
  // to an empty array so manifests without skills validate cleanly.
  skills: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
  strategy: z.enum(['auto', 'single-pass', 'map-reduce']).default('auto'),
  // CI gate policy (see CiFailOn) — when the posted review should BLOCK
  // (REQUEST_CHANGES + fail the check) vs just comment. Default: block on critical.
  ci_fail_on: CiFailOn.default('critical'),
});
export type AgentManifest = z.infer<typeof AgentManifest>;
/** Caller-facing input type — `.default()` fields stay optional. */
export type AgentManifestInput = z.input<typeof AgentManifest>;

/** Export options shared by the preview and the export request. */
export const CiExportOptions = z.object({
  repo: z.string().min(1), // "owner/name"
  target: CiTarget.default('gha'),
  post_as: CiPostAs.default('github_review'),
  triggers: z.array(CiTrigger).min(1).default(['opened', 'synchronize']),
});
export type CiExportOptions = z.infer<typeof CiExportOptions>;

/** Request body for `POST /agents/:id/export-ci`. */
export const CiExportInput = CiExportOptions.extend({
  /** unused since SPEC-06 */
  action: z.enum(['open_pr', 'files']).default('open_pr'),
  /** unused since SPEC-06 */
  base: z.string().default('main'),
  /** Edited file contents sent back by the studio. */
  files: z.array(z.object({ path: z.string(), contents: z.string() })).default([]),
});
export type CiExportInput = z.infer<typeof CiExportInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type CiExportInputBody = z.input<typeof CiExportInput>;

/** Response of the export preview. */
export const CiPreview = z.object({
  files: z.array(CiFile),
  generator_version: z.number().int(),
  config_hash: z.string(),
});
export type CiPreview = z.infer<typeof CiPreview>;

export const CiInstallationState = z.enum(['pr_open', 'active', 'pr_closed']);
export type CiInstallationState = z.infer<typeof CiInstallationState>;

export const CiInstallationOptions = z.object({
  post_as: CiPostAs,
  triggers: z.array(CiTrigger),
});
export type CiInstallationOptions = z.infer<typeof CiInstallationOptions>;

/** A persisted CI installation (mirrors `ci_installations`). */
export const CiInstallation = z.object({
  id: z.string(),
  agent_id: z.string(),
  repo: z.string(),
  target_type: CiTarget,
  installed_at: z.string(),
  generator_version: z.number().int().nullable(),
  pr_url: z.string().nullable(),
  state: CiInstallationState,
  outdated: z.boolean(),
  options: CiInstallationOptions,
  last_checked_at: z.string().nullable(),
  latest_run: z
    .object({ ran_at: z.string().nullable(), status: z.string().nullable() })
    .nullable(),
});
export type CiInstallation = z.infer<typeof CiInstallation>;

/** Response of `POST /agents/:id/export-ci`. */
export const CiExport = z.object({
  installation: CiInstallation,
  files: z.array(CiFile),
  pr_url: z.string().nullable(),
});
export type CiExport = z.infer<typeof CiExport>;

/** Result of updating installed workflows to the current generator version. */
export const CiUpdateResult = z.object({
  results: z.array(
    z.object({
      installation_id: z.string(),
      repo: z.string(),
      pr_url: z.string().nullable(),
      error: z.object({ code: z.string(), message: z.string() }).nullable(),
    }),
  ),
});
export type CiUpdateResult = z.infer<typeof CiUpdateResult>;

export const CiRunStatus = z.enum(['succeeded', 'failed', 'no_findings', 'running']);
export type CiRunStatus = z.infer<typeof CiRunStatus>;

export const CiRunReason = z.enum(['no_artifact', 'invalid_artifact']);
export type CiRunReason = z.infer<typeof CiRunReason>;

/** A CI run row (mirrors `ci_runs`) — ingested from GitHub Actions artifacts. */
export const CiRun = z.object({
  id: z.string(),
  ci_installation_id: z.string().nullable(),
  pr_number: z.number().int().nullable(),
  ran_at: z.string().nullable(),
  status: z.string().nullable(),
  findings_count: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  /** The Actions run URL. */
  github_url: z.string().nullable(),
  source: z.string().nullable(),
  /** The agent name. */
  agent: z.string().nullish(),
  duration_s: z.number().nullish(),
  repo: z.string().nullable(),
  repo_id: z.string().nullable(),
  pr_title: z.string().nullable(),
  agent_id: z.string().nullable(),
  verdict: Verdict.nullable(),
  critical: z.number().int().nullable(),
  warning: z.number().int().nullable(),
  suggestion: z.number().int().nullable(),
  reason: CiRunReason.nullable(),
  head_sha: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
});
export type CiRun = z.infer<typeof CiRun>;

export const CiRunList = z.object({
  runs: z.array(CiRun),
  truncated: z.boolean(),
});
export type CiRunList = z.infer<typeof CiRunList>;

/** Query of `GET /ci/runs`. */
export const CiRunsQuery = z.object({
  period_days: z.coerce
    .number()
    .pipe(z.union([z.literal(7), z.literal(30), z.literal(90)]))
    .default(7),
  agent_id: z.string().uuid().optional(),
  repo: z.string().optional(),
  status: CiRunStatus.optional(),
});
export type CiRunsQuery = z.infer<typeof CiRunsQuery>;

export const CiRefreshInput = z.object({
  manual: z.boolean().default(false),
});
export type CiRefreshInput = z.infer<typeof CiRefreshInput>;

export const CiRefreshReport = z.object({
  checked: z.number().int(),
  skipped: z.number().int(),
  ingested: z.number().int(),
  errors: z.array(
    z.object({ installation_id: z.string(), repo: z.string(), message: z.string() }),
  ),
});
export type CiRefreshReport = z.infer<typeof CiRefreshReport>;

/**
 * The artifact shape uploaded by the CI action (`devdigest-result.json`).
 * Ingested back on refresh to populate `ci_runs` (L06).
 */
export const CiResultArtifact = z.object({
  findings_count: z.number().int(),
  critical: z.number().int().nullish(),
  warning: z.number().int().nullish(),
  suggestion: z.number().int().nullish(),
  blockers: z.number().int(),
  verdict: Verdict,
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullish(),
  agent: z.string(),
  version: z.string().nullish(),
  pr_number: z.number().int().nullish(),
});
export type CiResultArtifact = z.infer<typeof CiResultArtifact>;

// ===========================================================================
// Conformance (PRD ↔ PR) — API record (the analysis shape is `Conformance`)
// ===========================================================================

/** Request body for `POST /pulls/:id/conformance`. */
export const ConformanceInput = z.object({
  /** Spec path/id to compare against; if omitted, the first available spec. */
  spec: z.string().nullish(),
  provider: Provider.nullish(),
  model: z.string().nullish(),
});
export type ConformanceInput = z.infer<typeof ConformanceInput>;

/** A persisted conformance check (mirrors `conformance_checks` + the report). */
export const ConformanceReport = z.object({
  id: z.string(),
  pr_id: z.string(),
  report: Conformance,
});
export type ConformanceReport = z.infer<typeof ConformanceReport>;

// ===========================================================================
// Hooks (Secret-Leak + Phantom-API detectors) — emit grounding-exempt findings
// ===========================================================================

export const HookKind = z.enum(['secret_leak', 'phantom']);
export type HookKind = z.infer<typeof HookKind>;

/** Result of running the built-in detectors over a PR. */
export const HookScanResult = z.object({
  pr_id: z.string(),
  review_id: z.string().nullable(),
  findings: z.array(Finding),
});
export type HookScanResult = z.infer<typeof HookScanResult>;
