import type { AcceptTone } from "./helpers";

/** Accept-rate ring colour per tone. */
export const ACCEPT_TONE_COLOR: Record<AcceptTone, string> = {
  ok: "var(--ok)",
  warn: "var(--warn)",
  crit: "var(--crit)",
};

/** Placeholder tiles while the stats load (one per KPI tile). */
export const SKELETON_TILES = 4;
