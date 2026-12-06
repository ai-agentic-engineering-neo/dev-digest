/* hooks/blast.ts — React Query hook for /pulls/:id/blast (blast radius of a PR). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { BlastRadius } from "@devdigest/shared";

export const blastKeys = {
  detail: (prId: string | null) => ["pr-blast", prId] as const,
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
