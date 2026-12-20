import type { IconName } from "@devdigest/ui";

/** One agent's identity on the multi-agent pages: a colour token and an icon. */
export interface PaletteEntry {
  color: string;
  icon: IconName;
}

/** Colour and icon by position among the run's agents; wraps after the last. */
export const AGENT_PALETTE: PaletteEntry[] = [
  { color: "var(--accent)", icon: "Shield" },
  { color: "var(--info)", icon: "Zap" },
  { color: "var(--ok)", icon: "Eye" },
  { color: "var(--warn)", icon: "Bug" },
  { color: "var(--sugg)", icon: "Brain" },
  { color: "var(--pending)", icon: "Target" },
  { color: "var(--stale)", icon: "Code" },
  { color: "var(--failed)", icon: "Gauge" },
];

/** Colour of an agent that is not part of the run (an unchecked card). */
export const NEUTRAL_COLOR = "var(--text-muted)";
