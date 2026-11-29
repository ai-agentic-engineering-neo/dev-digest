/** Top-ranked source files sent to the model per run (decision 1). */
export const SAMPLE_COUNT = 12;
/** Config files sent next to the samples, at most. */
export const MAX_CONFIG_FILES = 6;
/** Per-sample budget: whichever limit is hit first. */
export const SAMPLE_MAX_LINES = 300;
export const SAMPLE_MAX_BYTES = 12 * 1024;
/** Per-config-file budget. */
export const CONFIG_MAX_BYTES = 4 * 1024;

/** Caps applied by code to the model's answer (the JSON schema itself stays unconstrained). */
export const MAX_CANDIDATES = 15;
export const SNIPPET_MAX_LINES = 20;

/** Config files looked up in the repo root and in each top-level folder of the samples. */
export const CONFIG_FILE_NAMES = [
  'tsconfig.json',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.eslintrc.cjs',
  'eslint.config.js',
  'eslint.config.mjs',
  '.prettierrc',
  '.prettierrc.json',
  'prettier.config.js',
] as const;

/** Name of the structured-output schema (also the MockLLMProvider fixture key). */
export const EXTRACTION_SCHEMA_NAME = 'ConventionExtraction';
/** One run is one model call; a slow model fails the request instead of hanging it. */
export const EXTRACTION_TIMEOUT_MS = 180_000;

export const DEFAULT_SKILL_NAME = 'repo-conventions';
/** Category heading for candidates the model left uncategorised. */
export const FALLBACK_CATEGORY = 'General';
