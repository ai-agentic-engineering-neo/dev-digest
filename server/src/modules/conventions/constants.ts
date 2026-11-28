/**
 * Config-file names sampled unconditionally when extracting conventions
 * (spec Design → Extraction flow, step 2). `readContainedFile` takes an exact
 * repo-relative path, not a glob, so the glob-ish patterns named in the spec
 * (`.eslintrc*`, `eslint.config.*`, `.prettierrc*`, `prettier.config.*`) are
 * expanded here into the concrete filenames each tool actually writes.
 * Missing ones are skipped silently by `readContainedFile` itself — no
 * directory listing needed, so `samples.ts` does no I/O beyond that one call
 * per candidate name.
 */
export const CONFIG_FILES: readonly string[] = [
  'tsconfig.json',
  '.eslintrc',
  '.eslintrc.json',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.eslintrc.yml',
  '.eslintrc.yaml',
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  'eslint.config.ts',
  '.prettierrc',
  '.prettierrc.json',
  '.prettierrc.js',
  '.prettierrc.cjs',
  '.prettierrc.yml',
  '.prettierrc.yaml',
  'prettier.config.js',
  'prettier.config.cjs',
  'prettier.config.mjs',
  '.editorconfig',
];

/** Byte cap for each sampled config file (~3 KB). */
export const CONFIG_FILE_MAX_BYTES = 3 * 1024;

/** How many top-ranked files `repoIntel.getConventionSamples` is asked for. */
export const RANKED_FILE_COUNT = 12;

/** Byte cap for each sampled ranked (source) file (~6 KB). */
export const RANKED_FILE_MAX_BYTES = 6 * 1024;

/** Line cap for each sampled ranked (source) file, applied after the byte cap. */
export const RANKED_FILE_MAX_LINES = 200;

/** Upper bound on candidates the model may return / evidence.ts may keep. */
export const MAX_OUTPUT_CANDIDATES = 15;

/** Max lines a candidate's evidence snippet may span before it's dropped. */
export const MAX_SNIPPET_LINES = 40;

/** Confidence is clamped into this closed range. */
export const CONFIDENCE_MIN = 0;
export const CONFIDENCE_MAX = 1;

/** Max chars a model-authored `rule` is capped to (matches `UpdateConventionBody`'s user-edit cap). */
export const MAX_RULE_LENGTH = 500;
