export function applyDiscount(subtotal: number): number {
  if (subtotal < 0) throw new RangeError("subtotal must be >= 0");
  const rate = subtotal > 500 ? 0.2 : subtotal > 100 ? 0.1 : 0;
  return Math.round(subtotal * (1 - rate) * 100) / 100;
}
