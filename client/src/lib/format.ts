/**
 * Number and date/time formatters shared across routes (M1 run cost badge).
 * `null`/`undefined` always render as "—": an unknown cost is never "$0.00".
 * Date formatters: `null`/`undefined` → "—"; an empty or unparseable string is
 * returned unchanged (never the browser's "Invalid Date").
 */

export const EMPTY = "—";

/** USD with precision that keeps tiny LLM costs readable:
 *  < $0.01 → 4 decimals ($0.0013), < $1 → 3 ($0.014), otherwise 2 ($1.20). */
export function formatUsd(usd: number | null | undefined): string {
  if (usd == null || !Number.isFinite(usd)) return EMPTY;
  const abs = Math.abs(usd);
  const digits = abs === 0 ? 2 : abs < 0.01 ? 4 : abs < 1 ? 3 : 2;
  return `$${usd.toFixed(digits)}`;
}

/** A 0..1 fraction as a whole percentage, e.g. 0.425 → "43%". */
export function formatPercent(fraction: number | null | undefined): string {
  if (fraction == null || !Number.isFinite(fraction)) return EMPTY;
  return `${Math.round(fraction * 100)}%`;
}

/** Compact token count: 950, 8.2K, 12K, 1.2M. */
export function formatTokensCompact(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return EMPTY;
  const compact = (v: number, unit: string) => {
    const s = Math.abs(v) < 10 ? v.toFixed(1) : v.toFixed(0);
    return `${s.replace(/\.0$/, "")}${unit}`;
  };
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return compact(n / 1_000_000, "M");
  if (abs >= 1_000) return compact(n / 1_000, "K");
  return String(Math.round(n));
}

/** Token flow in→out, e.g. "8.2K→1.3K". */
export function formatTokenFlow(
  tokensIn: number | null | undefined,
  tokensOut: number | null | undefined,
): string {
  if (tokensIn == null || tokensOut == null) return EMPTY;
  return `${formatTokensCompact(tokensIn)}→${formatTokensCompact(tokensOut)}`;
}

/** Full token total with thousands separators, e.g. "9,119 tok". */
export function formatTokensTotal(
  tokensIn: number | null | undefined,
  tokensOut: number | null | undefined,
): string {
  if (tokensIn == null && tokensOut == null) return EMPTY;
  return `${((tokensIn ?? 0) + (tokensOut ?? 0)).toLocaleString("en-US")} tok`;
}

function formatDate(iso: string | null | undefined, fmt: (d: Date) => string): string {
  if (iso == null) return EMPTY;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : fmt(d);
}

/** Locale date + time, e.g. "11/29/2026, 3:04:05 PM". */
export function formatDateTime(iso: string | null | undefined): string {
  return formatDate(iso, (d) => d.toLocaleString());
}

/** Locale time of day only, e.g. "3:04:05 PM". */
export function formatTime(iso: string | null | undefined): string {
  return formatDate(iso, (d) => d.toLocaleTimeString());
}

/** The local calendar day, e.g. "2026-11-29". */
export function formatDay(iso: string | null | undefined): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return formatDate(iso, (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`);
}

/** Compact relative time, e.g. "now", "3h", "2d" (PR list, conventions scan). */
export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return EMPTY;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return EMPTY;
  const m = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}
