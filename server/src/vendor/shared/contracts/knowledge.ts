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

// ---- Eval ----
export const EvalOwnerKind = z.enum(['skill', 'agent']);
export type EvalOwnerKind = z.infer<typeof EvalOwnerKind>;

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
  'imported_file',
  'extracted',
  'community',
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

/** Skill row as listed on the Skills page (adds how many agents use it). */
export const SkillListItem = Skill.extend({ agent_count: z.number().int() });
export type SkillListItem = z.infer<typeof SkillListItem>;

export const SkillCreate = z.object({
  name: z.string().min(1).max(120),
  description: z.string().min(1).max(1000),
  type: SkillType,
  body: z.string().min(1).max(100_000),
  source: SkillSource.optional(),
  enabled: z.boolean().optional(),
  /** Repo-relative files the skill was derived from (extracted skills). */
  evidence_files: z.array(z.string().max(500)).max(50).optional(),
});
export type SkillCreate = z.infer<typeof SkillCreate>;

export const SkillUpdate = SkillCreate.omit({ source: true }).partial();
export type SkillUpdate = z.infer<typeof SkillUpdate>;

export const SkillVersion = z.object({
  skill_id: z.string(),
  version: z.number().int(),
  body: z.string(),
  created_at: z.string(),
});
export type SkillVersion = z.infer<typeof SkillVersion>;

/** Import: the client sends the raw file (base64); the server only parses it. */
export const SkillImportRequest = z.object({
  filename: z.string().min(1).max(255),
  content_base64: z.string().min(1),
});
export type SkillImportRequest = z.infer<typeof SkillImportRequest>;

/** Preview of an imported skill. Nothing is saved until the user confirms. */
export const SkillImportPreview = z.object({
  name: z.string(),
  description: z.string(),
  type: SkillType,
  body: z.string(),
  /** Archive entries that were NOT read (scripts, binaries, extra files). Never executed. */
  ignored_files: z.array(z.string()),
  warnings: z.array(z.string()),
});
export type SkillImportPreview = z.infer<typeof SkillImportPreview>;

export const CommunitySkill = z.object({
  name: z.string(),
  repo: z.string(),
  stars: z.number().int(),
  lang: z.string(),
  desc: z.string(),
});
export type CommunitySkill = z.infer<typeof CommunitySkill>;

// ---- Conventions ----
export const ConventionCandidate = z.object({
  id: z.string(),
  rule: z.string(),
  evidence_path: z.string(),
  evidence_snippet: z.string(),
  confidence: z.number().min(0).max(1),
  accepted: z.boolean(),
});
export type ConventionCandidate = z.infer<typeof ConventionCandidate>;

/** Edit one candidate: its text and/or whether it is accepted. */
export const ConventionUpdate = z
  .object({
    rule: z.string().trim().min(1).max(500).optional(),
    accepted: z.boolean().optional(),
  })
  .refine((v) => v.rule !== undefined || v.accepted !== undefined, {
    message: 'Provide rule or accepted',
  });
export type ConventionUpdate = z.infer<typeof ConventionUpdate>;

/** Select / deselect every candidate of a repo at once. */
export const ConventionBulkAccept = z.object({ accepted: z.boolean() });
export type ConventionBulkAccept = z.infer<typeof ConventionBulkAccept>;

export const ConventionExtractResult = z.object({
  candidates: z.array(ConventionCandidate),
  /** How many files were sent to the model. */
  sampled_files: z.number().int(),
  /** Candidates the model proposed that failed the evidence check. */
  dropped: z.number().int(),
});
export type ConventionExtractResult = z.infer<typeof ConventionExtractResult>;

// ---- Agents ----
// 'openrouter' routes through the OpenAI-compatible API (OpenAIProvider with a
// custom baseURL) — used by the CI runner for cheap models (DeepSeek/GLM/MiniMax).
export const Provider = z.enum(['openai', 'anthropic', 'openrouter']);
export type Provider = z.infer<typeof Provider>;

// ---- Onboarding tour ----
// Placed after `Provider` (module-eval order: OnboardingModelRef uses it).
export const OnboardingMode = z.enum(['full', 'skeleton']);
export type OnboardingMode = z.infer<typeof OnboardingMode>;

export const OnboardingStatusReason = z.enum([
  'flag_off',
  'index_missing',
  'index_partial',
  'index_failed',
  'llm_not_configured',
  'llm_failed',
  'llm_invalid_output',
]);
export type OnboardingStatusReason = z.infer<typeof OnboardingStatusReason>;

export const OnboardingModelRef = z.object({ provider: Provider, model: z.string() });
export type OnboardingModelRef = z.infer<typeof OnboardingModelRef>;

// English sentence written by the server, or null.
export const OnboardingNote = z.string().nullable();
export type OnboardingNote = z.infer<typeof OnboardingNote>;

export const OnboardingArchitecture = z.object({
  body: z.string(), // markdown
  diagram: z.string().nullable(), // mermaid
  note: OnboardingNote,
});
export type OnboardingArchitecture = z.infer<typeof OnboardingArchitecture>;

// `reason` is '' when the LLM gave none or in skeleton mode.
export const OnboardingCriticalPath = z.object({ path: z.string(), reason: z.string() });
export type OnboardingCriticalPath = z.infer<typeof OnboardingCriticalPath>;

export const OnboardingRunStep = z.object({ command: z.string() });
export type OnboardingRunStep = z.infer<typeof OnboardingRunStep>;

// `why` is '' when there is none.
export const OnboardingReadingStep = z.object({ path: z.string(), why: z.string() });
export type OnboardingReadingStep = z.infer<typeof OnboardingReadingStep>;

export const OnboardingFirstTask = z.object({
  title: z.string(),
  why: z.string(),
  files: z.array(z.string()).min(1).max(3),
  difficulty: z.enum(['easy', 'medium']),
});
export type OnboardingFirstTask = z.infer<typeof OnboardingFirstTask>;

export const OnboardingTour = z.object({
  mode: OnboardingMode,
  status_reasons: z.array(OnboardingStatusReason),
  generated_at: z.string(), // ISO
  commit_sha: z.string(),
  index_sha: z.string(), // '' when there was no index
  files_indexed: z.number().int(),
  model: OnboardingModelRef.nullable(),
  architecture: OnboardingArchitecture,
  critical_paths: z.object({ items: z.array(OnboardingCriticalPath).max(8), note: OnboardingNote }),
  run_steps: z.object({ items: z.array(OnboardingRunStep).max(10), note: OnboardingNote }),
  reading_path: z.object({ items: z.array(OnboardingReadingStep).max(10), note: OnboardingNote }),
  first_tasks: z.object({ items: z.array(OnboardingFirstTask).max(5), note: OnboardingNote }),
});
export type OnboardingTour = z.infer<typeof OnboardingTour>;

export const OnboardingIndexStatus = z.enum(['full', 'partial', 'degraded', 'failed']);
export type OnboardingIndexStatus = z.infer<typeof OnboardingIndexStatus>;

export const OnboardingReadiness = z.object({
  cloned: z.boolean(),
  index_status: OnboardingIndexStatus,
  files_indexed: z.number().int(),
  index_sha: z.string(),
  stale: z.boolean(),
  model: OnboardingModelRef, // the model a generation would use now
});
export type OnboardingReadiness = z.infer<typeof OnboardingReadiness>;

export const OnboardingTourResponse = z.object({
  tour: OnboardingTour.nullable(),
  readiness: OnboardingReadiness,
});
export type OnboardingTourResponse = z.infer<typeof OnboardingTourResponse>;

export const OnboardingGenerateResponse = z.object({
  tour: OnboardingTour,
  attempt: z.object({
    outcome: OnboardingMode,
    status_reasons: z.array(OnboardingStatusReason),
  }),
});
export type OnboardingGenerateResponse = z.infer<typeof OnboardingGenerateResponse>;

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
  /** Number of skills linked to this agent (list/get only). */
  skill_count: z.number().int().optional(),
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
