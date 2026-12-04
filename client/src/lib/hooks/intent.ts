/* hooks/intent.ts — React Query hooks for the M3 Intent Layer: read the PR's
   derived intent, (re-)derive it, and refresh it after a review run.
   Components never call `api` directly. */
"use client";

import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "./keys";
import { api } from "../api";
import type { DeriveIntentInput, PrIntentRecord } from "@devdigest/shared";

/** The stored intent for a PR (`stale` when the head moved), or null if none yet. */
export function usePrIntent(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prIntent(prId),
    queryFn: () => api.get<PrIntentRecord | null>(`/pulls/${prId}/intent`),
    enabled: !!prId,
  });
}

/** Derive (or with `{force: true}` re-derive) the intent; updates the cached record. */
export function useDeriveIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DeriveIntentInput = {}) =>
      api.post<PrIntentRecord>(`/pulls/${prId}/intent/derive`, input),
    onSuccess: (record) => qc.setQueryData(queryKeys.prIntent(prId), record),
  });
}

/** Refetch a PR's intent — a review run derives (or reuses) it before the agents. */
export function useInvalidatePrIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return React.useCallback(() => {
    if (prId) qc.invalidateQueries({ queryKey: queryKeys.prIntent(prId) });
  }, [qc, prId]);
}
