/* hooks/brief.ts — PR risk brief: the stored brief + its latest generation attempt. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "./keys";
import { api } from "../api";
import type { BriefGenerateAccepted, PrBriefState } from "@devdigest/shared";

export const BRIEF_POLL_MS = 2000;

/** GET /pulls/:id/brief; polls every 2 s while a generation is queued/running. */
export function usePrBrief(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prBrief(prId),
    queryFn: () => api.get<PrBriefState>(`/pulls/${prId}/brief`),
    enabled: !!prId,
    refetchInterval: (query) => {
      const status = query.state.data?.latest_generation?.status;
      return status === "queued" || status === "running" ? BRIEF_POLL_MS : false;
    },
    // The card shows its own ErrorState for GET failures (D14).
    meta: { inlineError: true },
  });
}

/** POST /pulls/:id/brief (202): seeds a queued generation, then refetches. */
export function useGeneratePrBrief(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<BriefGenerateAccepted>(`/pulls/${prId}/brief`),
    // The card toasts 429/503 itself (D14).
    meta: { inlineError: true },
    onSuccess: (accepted) => {
      qc.setQueryData<PrBriefState>(queryKeys.prBrief(prId), (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          latest_generation: {
            generation_id: accepted.generation_id,
            status: "queued",
            error: null,
            requested_at: new Date().toISOString(),
            started_at: null,
            finished_at: null,
          },
        };
      });
      qc.invalidateQueries({ queryKey: queryKeys.prBrief(prId) });
    },
  });
}

export type { BriefGenerateAccepted, PrBriefState };
