/* Constants for ConventionCard. The rule limit is a runtime value in @devdigest/shared, but
   client code may only `import type` from it (runtime imports break `next dev`). The `typeof`
   annotation makes typecheck fail if this drifts from the contract. */
import type { CONVENTION_RULE_MAX as CONTRACT_RULE_MAX } from "@devdigest/shared";

export const CONVENTION_RULE_MAX: typeof CONTRACT_RULE_MAX = 300;

/** Confidence thresholds (0..1) for the bar colour; same cut-offs as `ConfidenceNum`. */
export const CONFIDENCE_HIGH = 0.85;
export const CONFIDENCE_MID = 0.65;
