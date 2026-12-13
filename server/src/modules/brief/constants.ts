/**
 * M5 PR Brief: tunables. Every number that bounds the model input or clamps the
 * model output is named here.
 *
 * constants.ts is ring 0 (`domain-is-pure`), so it cannot import the M3 intent or
 * repo-intel constants. The `M3_*` values mirror them; `test/brief-caps.test.ts`
 * fails when either side drifts.
 */
import type { InputCaps } from './domain.js';

// ---- Mirrors of the M3 intent caps and repo-intel's signature cap (server AC-41) ----
export const M3_MAX_TITLE_CHARS = 300;
export const M3_MAX_INTENT_TEXT = 600;
export const M3_MAX_SCOPE_ITEMS = 8;
export const M3_MAX_SCOPE_ITEM_CHARS = 200;
export const M3_MAX_RISK_AREAS = 5;
export const M3_MAX_RISK_LABEL_CHARS = 80;
export const M3_MAX_RISK_PATHS = 3;
export const M3_MAX_RISK_PATH_RAW_CHARS = 300;
export const M3_MAX_ISSUES = 5;
export const REPO_INTEL_MAX_SIGNATURE_CHARS = 120;

// ---- Prompt budget (server AC-19, AC-20, AC-40) ----
export const BRIEF_BUDGET_TOKENS = 8000;
export const MAX_DESCRIPTION_CHARS = 4000;
export const CUT_DESCRIPTION_CHARS = 1000;
export const MAX_FILES_KEPT = 100;
export const MAX_RANGES_PER_FILE = 20;
export const MAX_SYMBOLS_LISTED = 50;
export const MAX_SPECS = 3;

// ---- Output clamps (server AC-33) ----
export const MAX_RISKS = 5;
export const MAX_FOCUS = 7;
export const MAX_SUMMARY_CHARS = 800;
export const MAX_TITLE_CHARS_OUT = 80;
export const MAX_REASON_CHARS = 200;

// ---- Input caps of the brief only (server AC-41) ----
export const MAX_ISSUE_LABEL_CHARS = 200;
export const MAX_BLAST_SUMMARY_CHARS = 300;
export const MAX_SYMBOL_KIND_CHARS = 20;

export const TOKENS_PER_CHAR_DIVISOR = 2;
export const PATH_TOKENS_PER_CHAR_DIVISOR = 3;
export const MAX_TOTALS_ENUM_TOKENS = 100;
export const MAX_INSTRUCTION_TOKENS = 2000;

const tokensFor = (chars: number): number => Math.ceil(chars / TOKENS_PER_CHAR_DIVISOR);

export const BRIEF_INPUT_CAPS: InputCaps = {
  title: M3_MAX_TITLE_CHARS,
  intent: M3_MAX_INTENT_TEXT,
  scopeItems: M3_MAX_SCOPE_ITEMS,
  scopeItemChars: M3_MAX_SCOPE_ITEM_CHARS,
  riskAreas: M3_MAX_RISK_AREAS,
  riskLabelChars: M3_MAX_RISK_LABEL_CHARS,
  riskPaths: M3_MAX_RISK_PATHS,
  riskPathChars: M3_MAX_RISK_PATH_RAW_CHARS,
  issues: M3_MAX_ISSUES,
  issueLabelChars: MAX_ISSUE_LABEL_CHARS,
  blastSummaryChars: MAX_BLAST_SUMMARY_CHARS,
  symbolNameChars: REPO_INTEL_MAX_SIGNATURE_CHARS,
  symbolFileChars: M3_MAX_RISK_PATH_RAW_CHARS,
  symbolKindChars: MAX_SYMBOL_KIND_CHARS,
  tokens: {
    title: tokensFor(M3_MAX_TITLE_CHARS),
    intent: tokensFor(M3_MAX_INTENT_TEXT),
    scopeItem: tokensFor(M3_MAX_SCOPE_ITEM_CHARS),
    riskLabel: tokensFor(M3_MAX_RISK_LABEL_CHARS),
    riskPath: Math.ceil(M3_MAX_RISK_PATH_RAW_CHARS / PATH_TOKENS_PER_CHAR_DIVISOR),
    issueLabel: tokensFor(MAX_ISSUE_LABEL_CHARS),
    blastSummary: tokensFor(MAX_BLAST_SUMMARY_CHARS),
    description: tokensFor(CUT_DESCRIPTION_CHARS),
  },
};

// ---- The model call ----
export const BRIEF_TIMEOUT_MS = 60_000;
export const BRIEF_MAX_TOKENS = 2000;
export const BRIEF_MAX_TOKENS_REASONING = 16_000;
export const BRIEF_TEMPERATURE = 0.2;
export const BRIEF_SCHEMA_NAME = 'PrBriefGeneration';

export const FINDING_SEVERITY_RANK: Record<string, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

// ---- Fixed fence labels (never derived from data) ----
export const FENCE = {
  title: 'pr-title',
  description: 'pr-description',
  issue: 'issue',
  intent: 'intent',
  doc: 'project-doc',
  finding: 'finding',
  files: 'file-path',
  blast: 'blast',
} as const;

// ---- `missing` / `trimmed` vocabularies (server AC-8, AC-22) ----
export const MISSING = [
  'intent:not_computed',
  'intent:failed',
  'blast:no_data',
  'blast:flag_off',
  'blast:index_failed',
  'blast:repo_too_large',
  'blast:index_partial',
  'blast:caller_limit',
  'specs:none_attached',
  'specs:no_clone',
] as const;

export const TRIMMED = [
  'specs',
  'findings',
  'blast_callers',
  'files',
  'description',
  'hunk_ranges',
  'blast_symbols',
] as const;
