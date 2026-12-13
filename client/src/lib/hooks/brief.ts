/* hooks/brief.ts — React Query hooks for the M5 PR brief: the stored brief
   (never triggers an LLM call) and a manual generate / refresh. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { BriefResponse } from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";

export function usePrBrief(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prBrief(prId),
    queryFn: () => api.get<BriefResponse>(`/pulls/${prId}/brief`),
    enabled: !!prId,
  });
}

/** Generate the brief now (one LLM call); the response replaces the cached one. */
export function useGenerateBrief(prId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<BriefResponse>(`/pulls/${prId}/brief`, {}),
    onSuccess: (res) => qc.setQueryData(queryKeys.prBrief(prId), res),
    meta: { errorUi: "inline" },
  });
}
