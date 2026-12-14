import { z } from 'zod';
import { Provider } from './knowledge.js';
import { Severity, FindingCategory } from './findings.js';

/**
 * Platform / scaffolding DTOs owned by F1:
 *  - settings (GET/PUT /settings, POST /settings/test-connection)
 *  - repos (POST/GET /repos, refresh, delete)
 *  - pulls (GET /repos/:id/pulls, GET /pulls/:id)
 *  - context (Project Context folder)
 */

// ---- Feature → model selection ----
/** System LLM features whose model is selectable in Settings (per-workspace). */
export const FeatureModelId = z.enum([
  'onboarding',
  'review_intent',
  'risk_brief',
  'conformance',
  'conventions',
]);
export type FeatureModelId = z.infer<typeof FeatureModelId>;

/** A chosen provider + model for one feature. */
export const FeatureModelChoice = z.object({
  provider: Provider,
  model: z.string().min(1),
});
export type FeatureModelChoice = z.infer<typeof FeatureModelChoice>;

/**
 * Registry of the selectable features: stable id, display label, and the
 * built-in default used when the workspace hasn't overridden the choice. The
 * defaults MIRROR each module's constants, so behaviour is unchanged until a
 * model is explicitly picked.
 */
export interface FeatureModelDef {
  id: FeatureModelId;
  label: string;
  description: string;
  defaultProvider: Provider;
  defaultModel: string;
}
export const FEATURE_MODELS: FeatureModelDef[] = [
  {
    id: 'onboarding',
    label: 'Onboarding Tour',
    description: 'Writes the per-repo onboarding tour.',
    defaultProvider: 'openrouter',
    defaultModel: 'deepseek/deepseek-v4-flash',
  },
  {
    id: 'review_intent',
    label: 'PR Review · Intent',
    description: 'Derives a PR’s intent and scope before review.',
    defaultProvider: 'openrouter',
    defaultModel: 'deepseek/deepseek-v4-flash',
  },
  {
    id: 'risk_brief',
    label: 'Risk Brief',
    description: 'Assesses merge risks for a pull request.',
    defaultProvider: 'openai',
    defaultModel: 'gpt-4.1',
  },
  {
    id: 'conformance',
    label: 'Conformance',
    description: 'Checks a PR against the project spec.',
    defaultProvider: 'openai',
    defaultModel: 'gpt-4.1',
  },
  {
    id: 'conventions',
    label: 'Conventions',
    description: 'Extracts coding conventions from the repo.',
    defaultProvider: 'openai',
    defaultModel: 'gpt-5.4',
  },
];

// ---- Settings ----
/**
 * Non-secret prefs/config. Secrets (API keys) are NOT stored here — they go
 * through SecretsProvider (.env in MVP). Settings is a flat key/value bag,
 * surfaced as a typed object for the well-known keys.
 */
export const CONTEXT_DOCS_DEFAULT_GLOBS = ['**/{specs,docs,insights}/**/*.md'] as const;
export const CONTEXT_DOCS_DEFAULT_MAX_DOC_TOKENS = 4000;
export const CONTEXT_DOCS_DEFAULT_MAX_RUN_TOKENS = 12000;

/** One Project Context search glob (repo-relative, POSIX, markdown only). */
export const ContextDocsGlob = z
  .string()
  .min(1)
  .max(200)
  .refine((g) => g.endsWith('.md'), { message: 'Glob must end with .md' })
  .refine((g) => !g.split('/').includes('..'), { message: "Glob must not contain a '..' segment" })
  .refine((g) => !g.startsWith('/') && !/^[A-Za-z]:/.test(g), { message: 'Glob must not be absolute' })
  .refine((g) => !g.includes('\\'), { message: 'Glob must not contain a backslash' });
export type ContextDocsGlob = z.infer<typeof ContextDocsGlob>;

export const ContextDocsGlobs = z.array(ContextDocsGlob).min(1).max(10);
export type ContextDocsGlobs = z.infer<typeof ContextDocsGlobs>;

export const SettingsKnown = z.object({
  polling_interval_min: z.number().int().min(1).default(5),
  theme: z.enum(['dark', 'light']).default('dark'),
  density: z.enum(['regular', 'compact']).default('regular'),
  sync_to_folder: z.boolean().default(true),
  automatic_reviews: z.boolean().default(false),
  /** Per-feature model overrides (provider+model), keyed by FeatureModelId. */
  feature_models: z.record(FeatureModelId, FeatureModelChoice).default({}),
  /** Project Context: search globs and token caps (workspace-wide). */
  context_docs_globs: ContextDocsGlobs.default([...CONTEXT_DOCS_DEFAULT_GLOBS]),
  context_docs_max_doc_tokens: z.number().int().min(500).max(20000).default(CONTEXT_DOCS_DEFAULT_MAX_DOC_TOKENS),
  context_docs_max_run_tokens: z.number().int().min(1000).max(50000).default(CONTEXT_DOCS_DEFAULT_MAX_RUN_TOKENS),
});
export type SettingsKnown = z.infer<typeof SettingsKnown>;

/** Full settings payload: well-known keys + arbitrary extras. */
export const Settings = SettingsKnown.passthrough();
export type Settings = z.infer<typeof Settings>;

/**
 * Partial update. If either Project Context cap key is present both must be,
 * and the per-document cap must not exceed the per-run cap.
 */
export const SettingsUpdate = Settings.partial().superRefine((v, ctx) => {
  const doc = v.context_docs_max_doc_tokens;
  const run = v.context_docs_max_run_tokens;
  if (doc === undefined && run === undefined) return;
  if (doc === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['context_docs_max_doc_tokens'], message: 'Required together with context_docs_max_run_tokens' });
  } else if (run === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['context_docs_max_run_tokens'], message: 'Required together with context_docs_max_doc_tokens' });
  } else if (doc > run) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['context_docs_max_doc_tokens'], message: 'Per-document cap must not exceed the per-run cap' });
  }
});
export type SettingsUpdate = z.infer<typeof SettingsUpdate>;

// ---- Connection test ----
export const ConnTestProvider = z.enum(['openai', 'anthropic', 'openrouter', 'github']);
export type ConnTestProvider = z.infer<typeof ConnTestProvider>;

export const ConnTestRequest = z.object({
  provider: ConnTestProvider,
  /** Optional API key/PAT to persist and then test (BYO key from the UI). */
  key: z.string().min(1).optional(),
});
export type ConnTestRequest = z.infer<typeof ConnTestRequest>;

export const ConnTestResult = z.object({
  provider: ConnTestProvider,
  ok: z.boolean(),
  message: z.string(),
  detail: z.unknown().optional(),
});
export type ConnTestResult = z.infer<typeof ConnTestResult>;

// ---- Secrets status (which provider keys are configured; never the values) ----
/** Boolean per provider: true ⇒ a key/PAT is stored. The value is never exposed. */
export const SecretsStatus = z.object({
  openai: z.boolean(),
  anthropic: z.boolean(),
  openrouter: z.boolean(),
  github: z.boolean(),
});
export type SecretsStatus = z.infer<typeof SecretsStatus>;

// ---- Repos ----
export const RepoInput = z.object({
  // Length cap only — which URLs are accepted (github.com only) is decided by
  // the server's parseRepoUrl, not by this schema.
  url: z.string().url().max(300),
});
export type RepoInput = z.infer<typeof RepoInput>;

export const Repo = z.object({
  id: z.string(),
  workspace_id: z.string(),
  owner: z.string(),
  name: z.string(),
  full_name: z.string(),
  default_branch: z.string(),
  clone_path: z.string().nullable(),
  last_polled_at: z.string().nullable(),
  created_by: z.string().nullable(),
});
export type Repo = z.infer<typeof Repo>;

// ---- Pull requests ----
export const PrStatus = z.enum(['needs_review', 'reviewed', 'stale', 'open', 'closed', 'merged']);
export type PrStatus = z.infer<typeof PrStatus>;

/** Compact finding shown in the PR list's Findings hover (list endpoint only). */
export const PrFindingPreview = z.object({
  id: z.string(),
  severity: Severity,
  category: FindingCategory,
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  confidence: z.number().min(0).max(1),
  rationale: z.string(), // truncated server-side
});
export type PrFindingPreview = z.infer<typeof PrFindingPreview>;

export const PrMeta = z.object({
  id: z.string().nullish(),
  number: z.number().int(),
  title: z.string(),
  author: z.string(),
  branch: z.string(),
  base: z.string(),
  head_sha: z.string(),
  additions: z.number().int(),
  deletions: z.number().int(),
  files_count: z.number().int(),
  status: PrStatus,
  opened_at: z.string().nullish(),
  updated_at: z.string().nullish(),
  // Latest-review score (list endpoint only; null/absent until reviewed).
  score: z.number().int().nullish(),
  // Cost of the PR's current review: sum of the latest done run per agent
  // (list endpoint only; null/absent when no run has cost data).
  cost_usd: z.number().nullish(),
  // Open (not dismissed) findings of the PR's current review: newest review per
  // agent (list endpoint only; absent/empty when never reviewed).
  findings: z.array(PrFindingPreview).nullish(),
});
export type PrMeta = z.infer<typeof PrMeta>;

export const PrFile = z.object({
  path: z.string(),
  additions: z.number().int(),
  deletions: z.number().int(),
  patch: z.string().nullish(),
  /** GitHub's file status; absent on stored files. */
  status: z
    .enum(['added', 'removed', 'modified', 'renamed', 'copied', 'changed', 'unchanged'])
    .optional(),
});
export type PrFile = z.infer<typeof PrFile>;

export const PrCommit = z.object({
  sha: z.string(),
  message: z.string(),
  author: z.string(),
  committed_at: z.string().nullish(),
});
export type PrCommit = z.infer<typeof PrCommit>;

export const IssueMeta = z.object({
  number: z.number().int(),
  title: z.string(),
  body: z.string().nullish(),
  state: z.string(),
  /** GitHub serves pull requests from the issues API too; true marks one. */
  is_pull_request: z.boolean().optional(),
});
export type IssueMeta = z.infer<typeof IssueMeta>;

export const PrDetail = PrMeta.extend({
  body: z.string().nullish(),
  files: z.array(PrFile),
  commits: z.array(PrCommit),
  linked_issue: IssueMeta.nullish(),
});
export type PrDetail = z.infer<typeof PrDetail>;

// ---- PR review (inline) comments ----
/**
 * A GitHub PR review comment anchored to a diff line. Mirrors the fields the
 * "Files changed" tab needs to render threads inline; `line` is the position in
 * the current diff (null when GitHub can no longer anchor it → `is_outdated`).
 */
export const PrReviewComment = z.object({
  id: z.number().int(),
  path: z.string(),
  line: z.number().int().nullable(),
  original_line: z.number().int().nullable(),
  side: z.enum(['LEFT', 'RIGHT']),
  body: z.string(),
  user: z.string(),
  created_at: z.string(),
  html_url: z.string(),
  in_reply_to_id: z.number().int().nullable(),
  /** GitHub couldn't anchor it to the current diff (line == null). */
  is_outdated: z.boolean(),
});
export type PrReviewComment = z.infer<typeof PrReviewComment>;

/** Body for POST /pulls/:id/comments (create one inline comment / reply). */
export const PrCommentInput = z.object({
  path: z.string().min(1),
  line: z.number().int().positive(),
  side: z.enum(['LEFT', 'RIGHT']).optional(),
  body: z.string().min(1),
  /** Reply to an existing review comment thread (its comment id). */
  in_reply_to: z.number().int().optional(),
});
export type PrCommentInput = z.infer<typeof PrCommentInput>;

// ---- Project Context ----
export const SpecFile = z.object({
  path: z.string(),
  content: z.string().nullish(),
  size: z.number().int().nullish(),
  updated_at: z.string().nullish(),
});
export type SpecFile = z.infer<typeof SpecFile>;

export const IndexStatus = z.object({
  status: z.enum(['idle', 'cloning', 'parsing', 'embedding', 'done', 'error']),
  pct: z.number().min(0).max(100),
  message: z.string().nullish(),
  chunks_indexed: z.number().int().nullish(),
});
export type IndexStatus = z.infer<typeof IndexStatus>;

// ---- PR lookup by repo name + PR number (`GET /pulls/lookup`) ----
export const PullLookup = z.object({
  repo_id: z.string(),
  pr_id: z.string(),
  number: z.number().int(),
  title: z.string(),
  status: z.string(),
});
export type PullLookup = z.infer<typeof PullLookup>;

// ---- Run request (review trigger; owned by A2, contract lives here) ----
/** Max distinct agents in one multi-agent run. */
export const MAX_AGENTS_PER_RUN = 10;

export const RunRequest = z
  .object({
    agentId: z.string().optional(),
    all: z.boolean().optional(),
    /** Multi-agent run: distinct agent ids (repeats allowed, treated as one). */
    agentIds: z.array(z.string().uuid()).min(1).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.agentIds === undefined) return;
    if (val.agentId !== undefined || val.all !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['agentIds'],
        message: 'agentIds cannot be combined with agentId or all',
      });
    }
    if (new Set(val.agentIds).size > MAX_AGENTS_PER_RUN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['agentIds'],
        message: `agentIds may contain at most ${MAX_AGENTS_PER_RUN} distinct ids`,
      });
    }
  });
export type RunRequest = z.infer<typeof RunRequest>;

// ---- Structured API error envelope (returned by the API; UX taxonomy is FE) ----
export const ApiErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;
