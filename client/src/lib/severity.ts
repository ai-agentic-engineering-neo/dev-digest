/**
 * Finding severity levels shared across routes (PR list FINDINGS column, PR page counters and panel).
 * Type-only import: a value import pulls the vendor/shared barrel into the Next bundle,
 * whose `./contracts/*.js` specifiers webpack cannot resolve to the `.ts` sources.
 */
import type { Severity } from "@devdigest/shared";

/** The three severity levels, in display order. */
export const SEVERITY_LEVELS = ["CRITICAL", "WARNING", "SUGGESTION"] as const satisfies readonly Severity[];

// Compile-time guard: fails typecheck if the Severity enum gains a level missing above.
type MissingSeverity = Exclude<Severity, (typeof SEVERITY_LEVELS)[number]>;
const _allSeveritiesListed: [MissingSeverity] extends [never] ? true : never = true;
void _allSeveritiesListed;
