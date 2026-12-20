/* list-order.ts — reorder rules shared by every ordered, attachable list. */

/** A copy of `list` with the item at `from` moved to `to` (indexes clamped). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length) return next;
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item as T);
  return next;
}

/**
 * Whether moving the row at `from` to `to` changes anything. `moveItem` would
 * clamp an out-of-range target, so a move past either end is refused here
 * instead of posting an unchanged list.
 */
export function canMove(length: number, from: number, to: number): boolean {
  return from !== to && from >= 0 && from < length && to >= 0 && to < length;
}
