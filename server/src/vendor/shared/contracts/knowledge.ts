import { z } from 'zod';

/**
 * Conformance, Onboarding, Eval, Memory, Conventions, Skills,
 * Agents and their DTOs.
 */

// ---- Conformance ----
export const ConformanceStatus = z.enum(['implemented', 'missing', 'out_of_scope']);
export type ConformanceStatus = z.infer<typeof ConformanceStatus>;

export const ConformanceItem = z.object({
  requirement: z.string(),
  status: ConformanceStatus,
  evidence_file: z.string().nullish(),
  notes: z.string().nullish(),
});
export type ConformanceItem = z.infer<typeof ConformanceItem>;

export const Conformance = z.object({
  spec_id: z.string(),
  spec_title: z.string(),
  items: z.array(ConformanceItem),
  completeness_pct: z.number().min(0).max(100),
});
export type Conformance = z.infer<typeof Conformance>;

// ---- Onboarding ----
export const OnboardingLink = z.object({
  label: z.string(),
  path: z.string(),
});
export type OnboardingLink = z.infer<typeof OnboardingLink>;

export const OnboardingSection = z.object({
  kind: z.string(),
  title: z.string(),
  body: z.string(), // markdown
  diagram: z.string().nullish(), // mermaid
  links: z.array(OnboardingLink),
});
export type OnboardingSection = z.infer<typeof OnboardingSection>;

export const Onboarding = z.object({
  sections: z.array(OnboardingSection),
});
export type Onboarding = z.infer<typeof Onboarding>;

// ---- Eval ----
export const EvalPerTrace = z.object({
  name: z.string(),
  pass: z.boolean(),
  expected: z.unknown(),
  actual: z.unknown(),
});
export type EvalPerTrace = z.infer<typeof EvalPerTrace>;

export const EvalRun = z.object({
  recall: z.number().min(0).max(1),
  precision: z.number().min(0).max(1),
  citation_accuracy: z.number().min(0).max(1),
  traces_passed: z.number().int(),
  traces_total: z.number().int(),
  duration_ms: z.number().int(),
  cost_usd: z.number().nullable(),
  per_trace: z.array(EvalPerTrace),
});
export type EvalRun = z.infer<typeof EvalRun>;

export const EvalOwnerKind = z.enum(['skill', 'agent']);
export type EvalOwnerKind = z.infer<typeof EvalOwnerKind>;

export const EvalCase = z.object({
  id: z.string(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string(),
  input_diff: z.string(),
  input_files: z.unknown(),
  input_meta: z.unknown(),
  expected_output: z.unknown(),
  notes: z.string().nullish(),
});
export type EvalCase = z.infer<typeof EvalCase>;

// ---- Memory ----
export const MemoryScope = z.enum(['repo', 'global', 'team']);
export type MemoryScope = z.infer<typeof MemoryScope>;

export const MemoryKind = z.enum([
  'decision',
  'convention',
  'preference',
  'fact',
  'learning',
]);
export type MemoryKind = z.infer<typeof MemoryKind>;

export const MemorySource = z.object({
  pr: z.number().int().nullish(),
  context: z.string(),
});
export type MemorySource = z.infer<typeof MemorySource>;

export const MemoryItem = z.object({
  content: z.string(),
  scope: MemoryScope,
  kind: MemoryKind,
  confidence: z.number().min(0).max(1),
  sources: z.array(MemorySource),
});
export type MemoryItem = z.infer<typeof MemoryItem>;

// ---- Skills ----
export const SkillType = z.enum(['rubric', 'convention', 'security', 'custom']);
export type SkillType = z.infer<typeof SkillType>;

export const SkillSource = z.enum([
  'manual',
  'imported_url',
  'extracted',
  'community',
  'imported_file',
]);
export type SkillSource = z.infer<typeof SkillSource>;

export const Skill = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  type: SkillType,
  source: SkillSource,
  body: z.string(),
  enabled: z.boolean(),
  version: z.number().int(),
  evidence_files: z.array(z.string()).nullish(),
});
export type Skill = z.infer<typeof Skill>;

/** One row of the Skills list. Rates are fractions 0..1 over the last 30 days; null = no data. */
export const SkillListItem = Skill.extend({
  used_by_count: z.number().int(),
  pull_rate: z.number().min(0).max(1).nullable(),
  accept_rate: z.number().min(0).max(1).nullable(),
});
export type SkillListItem = z.infer<typeof SkillListItem>;

/** An immutable snapshot of a skill body. */
export const SkillVersion = z.object({
  version: z.number().int(),
  body: z.string(),
  note: z.string().nullable(),
  created_at: z.string(),
});
export type SkillVersion = z.infer<typeof SkillVersion>;

/** Usage stats over the last 30 days, based on the runs that had the skill in the prompt. */
export const SkillStats = z.object({
  used_by: z.array(z.object({ id: z.string(), name: z.string() })),
  pull_rate: z.number().min(0).max(1).nullable(),
  accept_rate: z.number().min(0).max(1).nullable(),
  findings_30d: z.number().int(),
  findings_by_category: z.array(z.object({ category: z.string(), count: z.number().int() })),
});
export type SkillStats = z.infer<typeof SkillStats>;

/** Body of `POST /skills`. */
export const CreateSkillInput = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500),
  type: SkillType,
  body: z.string().min(1).max(32_000),
  enabled: z.boolean().optional(),
});
export type CreateSkillInput = z.infer<typeof CreateSkillInput>;

/** Body of `PUT /skills/:id`. `note` describes a body change (the version history). */
export const UpdateSkillInput = CreateSkillInput.partial().extend({
  note: z.string().max(200).optional(),
});
export type UpdateSkillInput = z.infer<typeof UpdateSkillInput>;

/** Body of `POST /skills/import/preview`. */
export const SkillImportPreviewInput = z.object({
  filename: z.string().min(1).max(255),
  content_base64: z.string().min(1),
});
export type SkillImportPreviewInput = z.infer<typeof SkillImportPreviewInput>;

/** What an uploaded `.md` / `.zip` would become. Nothing is saved yet. */
export const SkillImportPreview = z.object({
  name: z.string(),
  description: z.string(),
  type: SkillType,
  body: z.string(),
  ignored_files: z.array(
    z.object({ path: z.string(), reason: z.enum(['executable', 'unsupported']) }),
  ),
  warnings: z.array(z.string()),
});
export type SkillImportPreview = z.infer<typeof SkillImportPreview>;

/** Body of `POST /skills/import`: the preview the user confirmed (and may have edited). */
export const SkillImportInput = CreateSkillInput.omit({ enabled: true }).extend({
  filename: z.string().min(1).max(255),
});
export type SkillImportInput = z.infer<typeof SkillImportInput>;

/** `POST /skills/count-tokens`. */
export const CountTokensInput = z.object({ text: z.string().max(100_000) });
export type CountTokensInput = z.infer<typeof CountTokensInput>;
export const CountTokensResult = z.object({ tokens: z.number().int() });
export type CountTokensResult = z.infer<typeof CountTokensResult>;

export const CommunitySkill = z.object({
  name: z.string(),
  repo: z.string(),
  stars: z.number().int(),
  lang: z.string(),
  desc: z.string(),
});
export type CommunitySkill = z.infer<typeof CommunitySkill>;

// ---- Conventions ----
/** Review state of one extracted convention. */
export const ConventionStatus = z.enum(['pending', 'accepted', 'rejected']);
export type ConventionStatus = z.infer<typeof ConventionStatus>;

export const ConventionCandidate = z.object({
  id: z.string(),
  rule: z.string(),
  category: z.string(),
  evidence_path: z.string(),
  evidence_snippet: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  /** Commit the evidence was read at; null when unknown. */
  evidence_sha: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  status: ConventionStatus,
  /** Always `status === 'accepted'`. */
  accepted: z.boolean(),
});
export type ConventionCandidate = z.infer<typeof ConventionCandidate>;

export const ConventionScan = z.object({
  sample_count: z.number().int(),
  scanned_at: z.string(),
});
export type ConventionScan = z.infer<typeof ConventionScan>;

/** `GET /repos/:id/conventions`. */
export const ConventionList = z.object({
  items: z.array(ConventionCandidate),
  scan: ConventionScan.nullable(),
});
export type ConventionList = z.infer<typeof ConventionList>;

/** `POST /repos/:id/conventions/extract`. */
export const ConventionExtractResult = ConventionList.extend({
  /** Candidates that failed evidence verification and were not stored. */
  dropped: z.number().int(),
});
export type ConventionExtractResult = z.infer<typeof ConventionExtractResult>;

/** Body of `PATCH /repos/:id/conventions/:conventionId`. */
export const UpdateConventionInput = z
  .object({
    rule: z.string().trim().min(1).max(500).optional(),
    status: ConventionStatus.optional(),
  })
  .refine((v) => v.rule !== undefined || v.status !== undefined, {
    message: 'Provide rule or status',
  });
export type UpdateConventionInput = z.infer<typeof UpdateConventionInput>;

/** `GET /repos/:id/conventions/skill-preview`: built from accepted conventions only. */
export const ConventionSkillDraft = z.object({
  name: z.string(),
  description: z.string(),
  body: z.string(),
  convention_count: z.number().int(),
});
export type ConventionSkillDraft = z.infer<typeof ConventionSkillDraft>;

/** Body of `POST /repos/:id/conventions/skill`. */
export const CreateConventionSkillInput = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500),
  body: z.string().min(1).max(32_000),
  enabled: z.boolean().optional(),
});
export type CreateConventionSkillInput = z.infer<typeof CreateConventionSkillInput>;

export const CreatedConventionSkill = z.object({
  id: z.string(),
  name: z.string(),
});
export type CreatedConventionSkill = z.infer<typeof CreatedConventionSkill>;

// ---- Agents ----
// 'openrouter' routes through the OpenAI-compatible API (OpenAIProvider with a
// custom baseURL) — used by the CI runner for cheap models (DeepSeek/GLM/MiniMax).
export const Provider = z.enum(['openai', 'anthropic', 'openrouter']);
export type Provider = z.infer<typeof Provider>;

// Review execution strategy (matches @devdigest/reviewer-core's ReviewStrategy):
//  - single-pass: send the WHOLE diff in ONE model call (default)
//  - map-reduce:  one model call PER changed file (for very large diffs)
//  - auto:        single-pass, switching to map-reduce when the diff is large
export const ReviewStrategy = z.enum(['single-pass', 'map-reduce', 'auto']);
export type ReviewStrategy = z.infer<typeof ReviewStrategy>;

// CI gate policy — when a review should BLOCK (REQUEST_CHANGES + fail the check)
// vs just comment. Deterministic from finding severities, NOT the model's verdict:
//  - never:    never block, always comment (advisory only)
//  - critical: block iff >=1 CRITICAL finding (default)
//  - warning:  block iff >=1 WARNING or CRITICAL finding
//  - any:      block iff >=1 finding of any severity
export const CiFailOn = z.enum(['never', 'critical', 'warning', 'any']);
export type CiFailOn = z.infer<typeof CiFailOn>;

export const Agent = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  enabled: z.boolean(),
  version: z.number().int(),
  strategy: ReviewStrategy.default('single-pass'),
  ci_fail_on: CiFailOn.default('critical'),
  // Inject repo-intel context (repo skeleton + callers + rank note) into this
  // agent's review prompt. Default on; gated again by the global flag.
  repo_intel: z.boolean().default(true),
  /** Number of skills linked to the agent. */
  skill_count: z.number().int().nullish(),
});
export type Agent = z.infer<typeof Agent>;

export const AgentSkillLink = z.object({
  agent_id: z.string(),
  skill_id: z.string(),
  order: z.number().int(),
});
export type AgentSkillLink = z.infer<typeof AgentSkillLink>;

// The immutable config snapshot captured in `agent_versions` whenever an agent's
// config changes (everything but `enabled`). Mirrors the shape written by the
// agents repository — provider/model/prompt/output_schema/strategy/gate/repo_intel
// plus the ordered skill ids linked at snapshot time. Used for reproducibility
// (eval replays a past version) and for surfacing an agent's edit history.
export const AgentVersionConfig = z.object({
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  strategy: ReviewStrategy,
  ci_fail_on: CiFailOn,
  repo_intel: z.boolean(),
  skills: z.array(z.string()),
});
export type AgentVersionConfig = z.infer<typeof AgentVersionConfig>;

export const AgentVersion = z.object({
  agent_id: z.string(),
  version: z.number().int(),
  config: AgentVersionConfig,
  created_at: z.string(),
});
export type AgentVersion = z.infer<typeof AgentVersion>;
