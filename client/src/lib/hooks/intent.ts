/* hooks/intent.ts — React Query hooks for the PR intent (M3 intent layer): the stored
   intent of a PR and the synchronous derive / re-derive call. Not re-exported from the
   hooks barrel: import from "@/lib/hooks/intent". */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DeriveIntentInput, PrIntentResponse } from "@devdigest/shared";
import { api } from "../api";

/** One factory for the intent domain: generic → specific, so a prefix invalidates a branch. */
export const intentKeys = {
  all: ["intent"] as const,
  pr: (prId: string) => [...intentKeys.all, "pr", prId] as const,
};

/** Stored intent of a PR, plus whether it is stale against the PR's current head. */
export function usePrIntent(prId: string | null | undefined) {
  return useQuery({
    queryKey: intentKeys.pr(prId ?? ""),
    queryFn: () => api.get<PrIntentResponse>(`/pulls/${prId}/intent`),
    enabled: !!prId,
  });
}

/**
 * Derive (or re-derive with `force: true`) the PR intent. Synchronous on the server and
 * costs one cheap model call; the response replaces the cached intent.
 */
export function useDeriveIntent(prId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DeriveIntentInput) =>
      api.post<PrIntentResponse>(`/pulls/${prId}/intent`, input),
    onSuccess: (data) => {
      qc.setQueryData<PrIntentResponse>(intentKeys.pr(prId), data);
    },
  });
}
