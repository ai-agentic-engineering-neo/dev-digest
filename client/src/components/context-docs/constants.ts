/** Route of the repository import flow (the no-repository empty state links here). */
export const IMPORT_ROUTE = "/onboarding";

/** The heading line of the serialized block, as the run prompt names it. */
export const BLOCK_HEADING = "## Project context";

/**
 * Project-context tokens one run may read; documents past it are left out as
 * `over_budget`. Mirrors PROJECT_CONTEXT_MAX_TOKENS in
 * server/src/modules/reviews/constants.ts (SPEC-01 server AC-20).
 */
export const PROJECT_CONTEXT_MAX_TOKENS = 8000;
