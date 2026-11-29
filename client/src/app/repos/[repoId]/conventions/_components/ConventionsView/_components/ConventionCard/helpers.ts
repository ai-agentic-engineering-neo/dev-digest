import type { ConventionStatus } from "@devdigest/shared";
import { CONFIDENCE_HIGH, CONFIDENCE_MID, CONVENTION_RULE_MAX } from "./constants";

/** The two review decisions a card offers. */
export type ReviewDecision = Exclude<ConventionStatus, "pending">;

/** Clicking the decision that is already active returns the card to `pending`. */
export function nextStatus(current: ConventionStatus, clicked: ReviewDecision): ConventionStatus {
  return current === clicked ? "pending" : clicked;
}

/** A rule problem: blank after trim, or over the contract max. */
export type RuleError = { kind: "required" } | { kind: "tooLong"; count: number; max: number };

/** Validates an edited rule the way the server will (trimmed, 1..CONVENTION_RULE_MAX). */
export function ruleError(rule: string): RuleError | null {
  const value = rule.trim();
  if (!value) return { kind: "required" };
  if (value.length > CONVENTION_RULE_MAX) return { kind: "tooLong", count: value.length, max: CONVENTION_RULE_MAX };
  return null;
}

/** Model confidence 0..1 → whole percent, clamped. */
export function confidencePct(confidence: number): number {
  return Math.round(Math.max(0, Math.min(1, confidence)) * 100);
}

/** Bar colour (CSS variable) for a confidence level. */
export function confidenceColor(confidence: number): string {
  if (confidence >= CONFIDENCE_HIGH) return "var(--ok)";
  if (confidence >= CONFIDENCE_MID) return "var(--warn)";
  return "var(--text-muted)";
}
