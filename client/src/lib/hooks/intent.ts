/* hooks/intent.ts — Intent Layer (M3): the PR's derived intent card. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "./keys";
import { api } from "../api";
import type { PrIntentResponse } from "@devdigest/shared";

/** The PR's persisted intent (`intent: null` until the first review run derives it). */
export function usePrIntent(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prIntent(prId),
    queryFn: () => api.get<PrIntentResponse>(`/pulls/${prId}/intent`),
    enabled: !!prId,
  });
}

/** Re-derive the intent now; the response replaces the cached card. */
export function useRegenerateIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PrIntentResponse>(`/pulls/${prId}/intent/regenerate`),
    onSuccess: (res) => {
      qc.setQueryData(queryKeys.prIntent(prId), res);
    },
  });
}

/** A review run settled (it may have re-derived the intent): refetch the card. */
export function useInvalidatePrIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return () => {
    if (prId) qc.invalidateQueries({ queryKey: queryKeys.prIntent(prId) });
  };
}
