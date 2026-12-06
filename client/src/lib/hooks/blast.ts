/* hooks/blast.ts — React Query hook for /pulls/:id/blast (blast radius of a PR). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { BlastRadius, PrHistory } from "@devdigest/shared";

export const blastKeys = {
  detail: (prId: string | null) => ["pr-blast", prId] as const,
  history: (prId: string | null) => ["pr-history", prId] as const,
};

/**
 * What a PR can break, read from the prebuilt code index (no model). Read once the PR data has
 * loaded (`prUpdatedAt > 0`): the server takes the changed files from the stored PR.
 */
export function usePrBlastRadius(prId: string | null, prUpdatedAt: number) {
  return useQuery({
    queryKey: blastKeys.detail(prId),
    queryFn: () => api.get<BlastRadius>(`/pulls/${prId}/blast`),
    enabled: prId != null && prUpdatedAt > 0,
    // The card shows the failure with a Retry button.
    meta: { silent: true },
  });
}

/**
 * Merged PRs that touched the same files, read from GitHub by the server. One request per page
 * view (5 min fresh). The section has its own Retry, so the hook neither retries nor toasts.
 */
export function usePrPriorPulls(prId: string | null, prUpdatedAt: number) {
  return useQuery({
    queryKey: blastKeys.history(prId),
    queryFn: () => api.get<PrHistory>(`/pulls/${prId}/history`),
    enabled: prId != null && prUpdatedAt > 0,
    retry: false,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    meta: { silent: true },
  });
}
