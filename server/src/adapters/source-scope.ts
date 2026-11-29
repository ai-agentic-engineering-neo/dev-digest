/**
 * Source-file scope shared by the code-analysis adapters (`astgrep`, `depgraph`).
 * Lives on the adapter side so adapters never import `modules/**`;
 * `modules/repo-intel/constants.ts` re-exports these values.
 */

/** File extensions we parse (diff-scoped in T1; whole walk in T2). */
export const SUPPORTED_EXT = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'] as const;

/** Signatures are trimmed to this many chars in the parse phase (cache stability). */
export const MAX_SIGNATURE_CHARS = 120;
