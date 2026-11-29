/**
 * Source-file scope: which files the indexer parses and how long a signature
 * may be. Plain values used by both `adapters/astgrep` and the repo-intel
 * pipelines, so they sit in the innermost ring that both may import.
 * `modules/repo-intel/constants.ts` re-exports them.
 */

/** File extensions we parse (diff-scoped in T1; whole walk in T2). */
export const SUPPORTED_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'] as const;

/** Signatures are trimmed to this many chars in the parse phase (cache stability). */
export const MAX_SIGNATURE_CHARS = 120;
