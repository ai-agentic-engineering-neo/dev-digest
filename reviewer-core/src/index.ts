/**
 * @devdigest/reviewer-core — the review engine.
 *
 * Pure review logic shared by the server (local reviews in the studio) and the
 * agent-runner (CI). NO database, GitHub, or filesystem access; the only side
 * effect is an LLM call through an INJECTED LLMProvider (so it is mock-testable).
 *
 * Consumers wire it via a tsconfig path alias (`@devdigest/reviewer-core` →
 * `../reviewer-core/src`) and consume the TypeScript source directly (tsx in
 * dev, vitest in tests, @vercel/ncc bundle in the runner). The package itself
 * never emits JS — its `build` is a type-check.
 */

// Prompt assembly + prompt-injection hardening.
export {
  assemblePrompt,
  wrapUntrusted,
  renderReviewIntent,
  type PromptParts,
  type AssembledPrompt,
  type ReviewIntent,
} from './prompt.js';

// Intent classifier (M3): a separate cheap-model call before the review. Its
// prompt carries PR text + file list + hunk headers only, never diff bodies.
export {
  buildIntentPrompt,
  INTENT_PROMPT_LIMITS,
  type IntentInput,
  type IntentFileInput,
  type IntentIssueInput,
  type IntentDocInput,
  type IntentUnavailableSource,
  type IntentPrompt,
  type IntentPromptPart,
} from './intent/prompt.js';
export {
  hunkHeadersFromPatch,
  MAX_HUNK_HEADERS_PER_FILE,
  MAX_HUNK_HEADER_CHARS,
  type HunkHeaderOptions,
} from './intent/hunk-headers.js';
export {
  classifyIntent,
  DEFAULT_INTENT_MAX_RETRIES,
  type ClassifyIntentArgs,
  type ClassifyIntentResult,
} from './intent/classify.js';

// Citation grounding — the mandatory mechanical gate for diff findings.
export {
  groundFindings,
  groundingSummary,
  TRUSTED_FULL_FILE_KINDS,
  MAX_FINDING_SPAN,
  type GroundingResult,
  type GroundingOptions,
} from './grounding.js';

// Structured-output helpers (Zod → JSON Schema + parse-with-repair).
export {
  toJsonSchema,
  extractJson,
  parseWithRepair,
  type JsonSchema,
  type ParseResult,
} from './llm/structured.js';

// Map-reduce helpers (reduce partials, slice a file's diff).
export { reduceReviews, sliceDiff } from './review/reduce.js';

// The engine entry point: given (diff + resolved agent inputs + LLM) → grounded Review.
export {
  reviewPullRequest,
  DEFAULT_MAP_THRESHOLD_LINES,
  DEFAULT_REVIEW_MAX_RETRIES,
  type ReviewInput,
  type ReviewOutcome,
  type ReviewEvent,
  type ReviewStrategy,
  type ReviewMode,
} from './review/run.js';

// Scope filter (M3, D-A/D-B): after grounding, before score. Also run inside
// reviewPullRequest when `applyScopeFilter` is set.
export {
  applyScopeFilter,
  isSecurityClass,
  isSerious,
  SCOPE_DROP_REASON,
  type ScopeFilterOptions,
  type ScopeFilterResult,
  type ScopeDropped,
} from './review/scope-filter.js';

// Output: grounded Review → GitHubReviewPayload (body + inline comments + event).
export {
  toReviewPayload,
  gateTriggered,
  countBlockers,
  type ToReviewOptions,
} from './output/to-review.js';

// The single OpenAI-compatible structured provider (OpenRouter), shared by the
// CI runner and the server's openrouter path. Owns session grouping + guards.
export { OpenRouterProvider, type OpenRouterProviderOptions } from './llm/openrouter.js';
