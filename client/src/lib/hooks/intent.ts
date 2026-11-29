/* hooks/intent.ts — React Query hooks for /pulls/:id/intent (M3). */
"use client";

import React from "react";
import {
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { api } from "../api";
import type { PrIntentResponse } from "@devdigest/shared";

export const intentKeys = {
  detail: (prId: string | null) => ["pr-intent", prId] as const,
  // Not under `detail`: invalidating the stored intent must never start a computation.
  ensure: (prId: string | null) => ["pr-intent-ensure", prId] as const,
  recompute: (prId: string | null) => ["recompute-intent", prId] as const,
};

/** Write a computed intent over whatever the detail query is reading. */
async function storeIntent(qc: QueryClient, prId: string | null, response: PrIntentResponse) {
  const queryKey = intentKeys.detail(prId);
  await qc.cancelQueries({ queryKey, exact: true });
  qc.setQueryData<PrIntentResponse>(queryKey, response);
}

/**
 * The stored intent (computes nothing). Read once the PR data has loaded
 * (`prUpdatedAt > 0`) and again after every refresh of it, which is when the
 * server may have learned of new commits; the previous answer stays meanwhile.
 */
export function usePrIntent(prId: string | null, prUpdatedAt: number) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: intentKeys.detail(prId),
    queryFn: () => api.get<PrIntentResponse>(`/pulls/${prId}/intent`),
    enabled: prId != null && prUpdatedAt > 0,
    staleTime: 0,
    // The card shows the failure with a Retry button.
    meta: { silent: true },
  });
  const seen = React.useRef({ prId, prUpdatedAt });
  React.useEffect(() => {
    const previous = seen.current;
    seen.current = { prId, prUpdatedAt };
    // The first load of the PR data enables the query, which reads by itself.
    if (previous.prId === prId && previous.prUpdatedAt > 0 && previous.prUpdatedAt !== prUpdatedAt) {
      void qc.invalidateQueries({ queryKey: intentKeys.detail(prId), exact: true });
    }
  }, [qc, prId, prUpdatedAt]);
  return query;
}

/**
 * The first computation of a missing intent: one attempt per page opening. A
 * query rather than an effect, so tab switches and re-renders cannot repeat it.
 */
export function useEnsureIntent(prId: string | null, enabled: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: intentKeys.ensure(prId),
    queryFn: async () => {
      const response = await api.post<PrIntentResponse>(`/pulls/${prId}/intent`);
      await storeIntent(qc, prId, response);
      return response;
    },
    // After a failure only `refetch` (the Retry button) asks again.
    enabled: (query) => prId != null && enabled && query.state.status !== "error",
    retry: false,
    staleTime: Infinity,
    // Dropped with the page, so the next opening tries again.
    gcTime: 0,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    meta: { silent: true },
  });
}

/** The recompute button. Pending state and error survive a tab switch. */
export function useRecomputeIntent(prId: string | null) {
  const qc = useQueryClient();
  const mutationKey = intentKeys.recompute(prId);
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: () => api.post<PrIntentResponse>(`/pulls/${prId}/intent/recompute`),
    onSuccess: (response) => storeIntent(qc, prId, response),
  });
  const isPending = useIsMutating({ mutationKey }) > 0;
  const error = useMutationState({
    filters: { mutationKey },
    select: (m) => m.state.error,
  }).at(-1);
  return { recompute: () => mutate(), isPending, error: error ?? null };
}

/**
 * Everything the PR page knows about its intent. Mounted by the page, so the
 * first computation starts on whichever tab is open.
 */
export function useIntentState(
  prId: string | null,
  pr: { updatedAt: number; isFetching: boolean },
) {
  const detail = usePrIntent(prId, pr.updatedAt);
  const missing =
    detail.isSuccess && detail.isFetchedAfterMount && detail.data.intent === null;
  const ensure = useEnsureIntent(prId, missing && !pr.isFetching);
  const record = detail.data?.intent ?? null;
  const error = ensure.error ?? (detail.data ? null : detail.error);
  return {
    record,
    /** The PR data is there, so an intent is being read or computed. */
    isAvailable: prId != null && pr.updatedAt > 0,
    isComputing: ensure.isFetching,
    error: record || ensure.isFetching ? null : error,
    retry: () => void (ensure.error ? ensure.refetch() : detail.refetch()),
  };
}

export type IntentState = ReturnType<typeof useIntentState>;
