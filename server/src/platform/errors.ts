/**
 * Transition shim: the error classes live in `src/kernel/errors.ts` (code only,
 * no HTTP status; statuses are mapped in `src/http/error-status.ts`). Deleted in
 * the final step of server/specs/onion-migration.md — import from kernel in new code.
 */
export * from '../kernel/errors.js';
