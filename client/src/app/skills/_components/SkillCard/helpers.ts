import { GOOD_ACCEPT_RATE } from "./constants";

export type AcceptTone = "good" | "warn";

/** How an accept rate reads; `null` when it is unknown. */
export function acceptTone(rate: number | null): AcceptTone | null {
  if (rate == null) return null;
  return rate >= GOOD_ACCEPT_RATE ? "good" : "warn";
}
