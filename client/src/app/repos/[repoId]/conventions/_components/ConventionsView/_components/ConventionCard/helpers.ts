import { HIGH_CONFIDENCE } from "./constants";

/** 0–1 confidence → whole percent for display. */
export function toPercent(confidence: number): number {
  return Math.round(Math.max(0, Math.min(1, confidence)) * 100);
}

/** Green when the model is confident, amber otherwise. */
export function confidenceColor(confidence: number): string {
  return confidence >= HIGH_CONFIDENCE ? "var(--ok)" : "var(--warn)";
}
