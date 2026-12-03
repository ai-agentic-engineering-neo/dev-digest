"use client";

import React from "react";
import type { ReviewRecord } from "@devdigest/shared";
import { newTokensSince, tokenBaseline, type TokenBaseline } from "./helpers";

/**
 * `{ fresh, built }` for the "N new tokens · built on M from last review" line.
 * The baseline is taken once, from the first loaded reviews; toggling Smart / Original
 * order never changes it, so `fresh` stays 0 until a new review run lands.
 */
export function useReviewTokens(runs: readonly ReviewRecord[] | undefined) {
  const baseline = React.useRef<TokenBaseline | null>(null);
  if (baseline.current === null && runs) baseline.current = tokenBaseline(runs);
  if (!runs || !baseline.current) return null;
  const fresh = newTokensSince(baseline.current, runs);
  const { built } = baseline.current;
  return fresh + built > 0 ? { fresh, built } : null;
}
