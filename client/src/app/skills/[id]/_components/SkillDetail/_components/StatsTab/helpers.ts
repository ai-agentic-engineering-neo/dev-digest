import { EMPTY } from "@/lib/format";

/** A 0..1 rate split for a stat tile: the number and its muted "%" suffix; "—" when unknown. */
export function percentParts(rate: number | null): { value: string; suffix?: string; score?: number } {
  if (rate == null || !Number.isFinite(rate)) return { value: EMPTY };
  const score = Math.round(rate * 100);
  return { value: String(score), suffix: "%", score };
}
