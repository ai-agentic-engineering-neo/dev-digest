import type { CiFailOn, CiInstallation } from "@devdigest/shared";

/** True when at least one installation is behind the current config or generator. */
export function anyOutdated(installations: readonly CiInstallation[]): boolean {
  return installations.some((i) => i.outdated);
}

/** Whether the "Fail CI on" button for `option` is the pressed one (`any` presses none). */
export function failOnPressed(value: CiFailOn, option: string): boolean {
  return value === option;
}

/** Compact age (`3h`, `2d`) for the latest run's time; no time → "—". */
export function relativeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "—";
  const m = Math.max(0, Math.round((now - then) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}
