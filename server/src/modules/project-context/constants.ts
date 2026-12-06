/**
 * Project-context constants (M5, SPEC-01).
 */

/** Directory names never walked or listed, at any depth. */
export const EXCLUDED_DIRS = ['node_modules', '.git', 'vendor'] as const;

/** At most this many documents are listed per repository. */
export const MAX_CONTEXT_DOCS = 1000;

/** A document larger than this is never listed or read (same cap as the checkout reader). */
export const MAX_CONTEXT_DOC_BYTES = 2 * 1024 * 1024;

/** How many leading bytes of a document are scanned for its title. */
export const TITLE_SCAN_BYTES = 8192;
