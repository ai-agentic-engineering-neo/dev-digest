export type RelativeAge = { unit: "now" } | { unit: "m" | "h" | "d"; value: number };

/** Age of `iso` as a unit and a count (minutes, hours or days); null when the time is missing or invalid. */
export function relativeAge(iso: string | null | undefined, now = Date.now()): RelativeAge | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  const m = Math.max(0, Math.round((now - then) / 60_000));
  if (m < 1) return { unit: "now" };
  if (m < 60) return { unit: "m", value: m };
  const h = Math.round(m / 60);
  if (h < 24) return { unit: "h", value: h };
  return { unit: "d", value: Math.round(h / 24) };
}

/** Compact English relative time (`now`, `5m`, `3h`, `2d`); no time → "—". For the PR list. */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  const age = relativeAge(iso, now);
  if (!age) return "—";
  return age.unit === "now" ? "now" : `${age.value}${age.unit}`;
}
