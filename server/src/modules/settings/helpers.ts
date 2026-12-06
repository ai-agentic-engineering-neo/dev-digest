import type { Settings } from '@devdigest/shared';

/** A persisted settings key/value row (non-secret prefs). */
export interface SettingsRow {
  key: string;
  value: unknown;
}

/**
 * Collapse key/value setting rows into a flat `Settings` object.
 * A later row with the same key wins, so callers may pass rows in any order
 * as long as overrides come last.
 */
export function rowsToSettings(rows: SettingsRow[]): Settings {
  const out: Record<string, unknown> = {};
  for (const r of rows) out[r.key] = r.value;
  return out as Settings;
}
