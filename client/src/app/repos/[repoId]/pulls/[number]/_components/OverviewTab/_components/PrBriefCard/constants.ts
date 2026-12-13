import type { PrBrief } from "@devdigest/shared";
import type { IconName, Severity } from "@devdigest/ui";

/** `missing` value → message key under `brief` (server AC-8). */
export const MISSING_KEY: Record<string, string> = {
  "intent:not_computed": "missing.intentNotComputed",
  "intent:failed": "missing.intentFailed",
  "blast:no_data": "missing.blastNoData",
  "blast:flag_off": "missing.blastFlagOff",
  "blast:index_failed": "missing.blastIndexFailed",
  "blast:repo_too_large": "missing.blastRepoTooLarge",
  "blast:index_partial": "missing.blastIndexPartial",
  "blast:caller_limit": "missing.blastCallerLimit",
  "specs:none_attached": "missing.specsNoneAttached",
  "specs:no_clone": "missing.specsNoClone",
};

/** `trimmed` value → message key under `brief` (server AC-22). */
export const TRIMMED_KEY: Record<string, string> = {
  specs: "trimmed.specs",
  findings: "trimmed.findings",
  blast_callers: "trimmed.blastCallers",
  files: "trimmed.files",
  description: "trimmed.description",
  hunk_ranges: "trimmed.hunkRanges",
  blast_symbols: "trimmed.blastSymbols",
};

export const SETTINGS_MODELS_HREF = "/settings/models";

/** The API error code of a generation that failed for want of an API key. */
export const NOT_CONFIGURED_CODE = "not_configured";

/** Risk severity → `SEV` token key (AC-27). */
export const RISK_SEVERITY_SEV: Record<PrBrief["risks"][number]["severity"], Severity> = {
  high: "CRITICAL",
  medium: "WARNING",
  low: "SUGGESTION",
};

/** Intent risk kind → icon (AC-27). */
export const RISK_KIND_ICON: Record<string, IconName> = {
  security: "Shield",
  dependency: "Boxes",
  performance: "Zap",
  data: "Database",
  api_contract: "Link",
  config: "Settings",
  other: "Info",
};

/** Skeleton bar widths while the first brief generates. */
export const SKELETON_WIDTHS: readonly string[] = ["90%", "75%", "60%"];

/** `path`, `path:N` or `path:N-M` (N ≤ M, both positive); anything else stays a whole path. */
export const RISK_REF_RE = /^(.+):(\d{1,9})(?:-(\d{1,9}))?$/;
