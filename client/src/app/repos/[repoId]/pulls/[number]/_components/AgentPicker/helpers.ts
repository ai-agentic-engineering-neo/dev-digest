/** Pure helpers for AgentPicker. */

/**
 * Which agents start checked: every enabled agent when nothing was stored,
 * otherwise exactly the stored agents that are still enabled (enabled order).
 */
export function initialSelection(enabledIds: string[], stored: string[] | null): string[] {
  if (stored === null) return [...enabledIds];
  const keep = new Set(stored);
  return enabledIds.filter((id) => keep.has(id));
}

/** Parse the stored JSON selection; anything that is not a string array is "nothing stored". */
export function parseStored(raw: string | null): string[] | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) && value.every((v) => typeof v === "string") ? value : null;
  } catch {
    return null;
  }
}

/** Estimated duration in whole seconds (at least 1); null when there is no estimate. */
export function estimateSeconds(durationMs: number | null | undefined): number | null {
  if (durationMs == null) return null;
  return Math.max(1, Math.round(durationMs / 1000));
}
