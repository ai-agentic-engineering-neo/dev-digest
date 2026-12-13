/* Cost and token formatting for agent runs, shared by RunCostBadge and the
   trace drawer. Missing data renders "—", never a fake "$0.00". */

/** Placeholder for a missing value — never render "$0.00" for "no data". */
export const NO_VALUE = "—";

/** Smallest amount `formatUsd` can show; anything below renders as "<$0.0001". */
export const MIN_SHOWN_USD = 0.0001;

/** Decimals for a USD amount: 4 below a cent, 3 below a dollar, else 2. */
function usdDecimals(usd: number): number {
  if (usd < 0.01) return 4;
  if (usd < 1) return 3;
  return 2;
}

/**
 * USD with precision scaled to magnitude so tiny per-run costs stay readable:
 * < $0.01 → 4 decimals ($0.0013), < $1 → 3 decimals ($0.014), else 2 ($1.27).
 * null/undefined (legacy run, unpriced model, failed run) → "—". A genuine 0
 * (free model) is a real value and renders "$0.00". A non-zero cost too small
 * to show renders "<$0.0001", never a fake "$0.0000".
 */
export function formatUsd(usd: number | null | undefined): string {
  if (usd == null || !Number.isFinite(usd)) return NO_VALUE;
  if (usd === 0) return "$0.00";
  if (usd < MIN_SHOWN_USD / 2) return `<$${MIN_SHOWN_USD}`;

  // Pick decimals from the ROUNDED value, so $0.00999 → "$0.010" (not
  // "$0.0100") and $0.9999 → "$1.00" (not "$1.000").
  const rounded = Number(usd.toFixed(usdDecimals(usd)));

  return `$${rounded.toFixed(usdDecimals(rounded))}`;
}

/** Compact token count: 950 → "950", 8_234 → "8.2K", 1_250_000 → "1.3M". */
export function formatTokenCount(count: number): string {
  if (count < 1000) return String(count);

  // Compare the ROUNDED thousands, so 999_950 → "1.0M" (not "1000.0K").
  const thousands = Math.round(count / 100) / 10;
  if (thousands < 1000) return `${thousands.toFixed(1)}K`;

  const millions = Math.round(count / 100_000) / 10;

  return `${millions.toFixed(1)}M`;
}

/** "8.2K→1.3K", or null when either side is unknown. */
export function formatTokenFlow(
  tokensIn: number | null | undefined,
  tokensOut: number | null | undefined,
): string | null {
  if (tokensIn == null || tokensOut == null) return null;

  return `${formatTokenCount(tokensIn)}→${formatTokenCount(tokensOut)}`;
}
