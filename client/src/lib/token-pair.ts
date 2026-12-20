/** Compact token count: 800 → "800", 8_200 → "8.2K", 15_000 → "15K", 1_250_000 → "1.3M". */
export function formatTokenCount(n: number): string {
  if (n < 1000) return String(n);
  const [div, unit] = n < 1_000_000 ? [1000, "K"] : [1_000_000, "M"];
  return `${(n / div).toFixed(1).replace(/\.0$/, "")}${unit}`;
}

/** "8.2K→1.3K" token in→out summary. */
export function formatTokenPair(tokensIn: number, tokensOut: number): string {
  return `${formatTokenCount(tokensIn)}→${formatTokenCount(tokensOut)}`;
}
