/**
 * Finding severity levels shared across routes (PR list FINDINGS column, PR page counters and panel).
 * Type-only import: a value import pulls the vendor/shared barrel into the Next bundle,
 * whose `./contracts/*.js` specifiers webpack cannot resolve to the `.ts` sources.
 */
import type { Severity } from "@devdigest/shared";

/** Display rank per severity (lower = more severe). Missing and extra keys fail typecheck. */
const SEVERITY_RANK = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 } as const satisfies Record<Severity, number>;

/** The three severity levels, in display order. */
export const SEVERITY_LEVELS = (Object.keys(SEVERITY_RANK) as Severity[]).sort(
  (a, b) => SEVERITY_RANK[a] - SEVERITY_RANK[b],
);
