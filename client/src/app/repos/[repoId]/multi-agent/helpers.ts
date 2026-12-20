import { AGENT_PALETTE, type PaletteEntry } from "./constants";

/** The palette entry for the agent at `position` (0-based); wraps after the last. */
export function agentPalette(position: number): PaletteEntry {
  return AGENT_PALETTE[((position % AGENT_PALETTE.length) + AGENT_PALETTE.length) % AGENT_PALETTE.length]!;
}

/** Agent id → palette position, by the agent's place in `orderedIds`. */
export function paletteByAgent(orderedIds: string[]): Map<string, number> {
  return new Map(orderedIds.map((id, i) => [id, i]));
}
