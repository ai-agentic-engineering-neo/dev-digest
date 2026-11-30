/* hooks/intent.ts — TanStack Query hooks for a PR's derived intent (M3).
   The ONLY place components get intent data from (FUA-D1). */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { PrIntentResponse } from "@devdigest/shared";

// ---- Query-key factory (FUA-D2) ----
export const intentKeys = {
  all: ["intent"] as const,
  pull: (prId: string) => ["intent", prId] as const,
};

// ---- Queries ----
/** Stored intent of a PR (never triggers a model call). `poll` refetches while a review runs. */
export function usePrIntent(prId: string | null | undefined, opts?: { poll?: boolean }) {
  return useQuery({
    queryKey: intentKeys.pull(prId ?? ""),
    queryFn: () => api.get<PrIntentResponse>(`/pulls/${prId}/intent`),
    enabled: !!prId,
    refetchInterval: opts?.poll ? 4000 : false,
  });
}

// ---- Mutations: cache updates live HERE, never in components (FUA-D3) ----
/** Force-recompute the intent now; the fresh record replaces the cached one. */
export function useDeriveIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<PrIntentResponse>(`/pulls/${prId}/intent`),
    onSuccess: (data) => qc.setQueryData(intentKeys.pull(prId ?? ""), data),
  });
}
