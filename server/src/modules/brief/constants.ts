/** Brief module constants (data only). Values come from the plan §Interfaces / spec NFR-3, AC-10, AC-21, AC-23. */

export const BRIEF_JOB_KIND = 'brief-generate';

// Lifecycle leases (seconds, enforced in SQL with the DB clock) and handler deadline (ms).
export const QUEUED_LEASE_SECONDS = 300;
export const RUNNING_LEASE_SECONDS = 90;
export const HANDLER_DEADLINE_MS = 55000;
export const MIN_LLM_WINDOW_MS = 5000;
export const TERMINAL_WRITE_RESERVE_MS = 2000;

// LLM call
export const INPUT_TOKEN_BUDGET = 8000;
export const TOKEN_SAFETY_MARGIN = 1.15;
/** Output cap incl. hidden reasoning tokens (reasoning models spend most of it before the JSON). */
export const LLM_MAX_TOKENS = 6000;
export const LLM_TIMEOUT_MS = 45000;

// Storage / versions
export const BRIEF_JSON_MAX_BYTES = 65536;
export const BRIEF_SCHEMA_VERSION = 1;
export const BRIEF_PROMPT_VERSION = 'brief-v1';

// NFR-3 output bounds
export const MAX_RISKS = 6;
export const MAX_REFS_PER_RISK = 3;
export const MAX_EVIDENCE_PER_ITEM = 5;
export const MAX_FOCUS_ITEMS = 8;

// NFR-3 fact bounds
export const MAX_CORE_WIRING_FILES = 100;
export const MAX_HUNKS_PER_FILE = 20;
export const MAX_CRITICAL_FINDINGS = 30;
export const MAX_SYMBOLS = 15;
export const MAX_CALLERS_PER_SYMBOL = 3;
export const MAX_CALLERS_TOTAL = 40;
export const MAX_ENDPOINTS = 20;
export const MAX_CRONS = 10;
export const MAX_ISSUE_TITLES = 5;
export const MAX_DOC_PATHS = 10;
export const MAX_INTENT_ITEMS = 5;
export const MAX_INTENT_ITEM_CHARS = 200;

// NFR-3 text bounds
export const MAX_DESCRIPTION_CHARS = 1500;
export const MAX_TITLE_CHARS = 300;

// AC-21 stored text caps
export const MAX_SUMMARY_CHARS = 600;
export const MAX_RISK_TITLE_CHARS = 80;
export const MAX_EXPLANATION_CHARS = 500;
export const MAX_REASON_CHARS = 160;

// AC-44 path rule
export const MAX_PATH_LENGTH = 512;

// AC-10 path rules (matched case-insensitively against the path / its segments)
export const AUTH_SEGMENT_RE = /(^|[/._-])(auth|session|token|password|permission|middleware)([/._-]|$)/i;
export const MIGRATION_PATH_RE = /(^|\/)migrations\//i;
export const CONFIG_PATH_RE = /(^|[/._-])(config|settings)([/._-]|$)|(^|\/)\.env/i;
export const DEPENDENCY_PATH_RE =
  /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|go\.mod|go\.sum|requirements[^/]*\.txt)$/i;
export const CI_PATH_RE = /(^|\/)\.github\/workflows\//i;
export const DEP_NAME_RE = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]{0,213}$/;

/** AC-23: fixed English titles worded as an area to check, per signal kind. */
export const SIGNAL_TITLE_TEMPLATES = {
  auth: 'Authentication and access handling in changed files',
  migration: 'Database migration changes',
  config: 'Configuration changes',
  dependency: 'Dependency changes',
  ci: 'CI workflow changes',
  deleted_test: 'Tests removed without replacement',
  public_surface: 'Public endpoints affected by this change',
  scheduled_job: 'Scheduled jobs affected by this change',
  large_pr: 'Large change that may need splitting',
} as const;
