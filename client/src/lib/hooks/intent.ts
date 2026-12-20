/* hooks/intent.ts — React Query hooks for the M3 PR intent: the stored record
   (never triggers an LLM call) and a manual recompute. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PrIntentResponse } from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";

export function usePrIntent(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prIntent(prId),
    queryFn: () => api.get<PrIntentResponse>(`/pulls/${prId}/intent`),
    enabled: !!prId,
  });
}

/** Derive the intent now (one LLM call); the response replaces the cached record. */
export function useRecomputeIntent(prId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PrIntentResponse>(`/pulls/${prId}/intent/recompute`, {}),
    onSuccess: (res) => qc.setQueryData(queryKeys.prIntent(prId), res),
    meta: { errorUi: "inline" },
  });
}
