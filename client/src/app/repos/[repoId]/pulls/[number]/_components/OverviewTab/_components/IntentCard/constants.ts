import type { IntentConfidence, IntentSourceStatus } from "@devdigest/shared";

/** Badge colours, as CSS variables (theme-aware). */
export interface Tone {
  color: string;
  bg: string;
}

const OK: Tone = { color: "var(--ok)", bg: "var(--ok-bg)" };
const WARN: Tone = { color: "var(--warn)", bg: "var(--warn-bg)" };
const CRIT: Tone = { color: "var(--crit)", bg: "var(--crit-bg)" };
const MUTED: Tone = { color: "var(--info)", bg: "var(--info-bg)" };

/* Local maps typed against the contract enums: client code may only `import type` from
   @devdigest/shared (client/INSIGHTS.md), and the Record makes typecheck fail when an
   enum value is added. */
export const CONFIDENCE_TONE: Record<IntentConfidence, Tone> = {
  high: OK,
  medium: WARN,
  low: CRIT,
};

export const SOURCE_STATUS_TONE: Record<IntentSourceStatus, Tone> = {
  fetched: OK,
  truncated: WARN,
  empty: MUTED,
  unavailable: CRIT,
};

/** Length of an abbreviated commit SHA in the stale badge. */
export const SHORT_SHA_LENGTH = 7;
