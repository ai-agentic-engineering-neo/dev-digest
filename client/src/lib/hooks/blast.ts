/* hooks/blast.ts — React Query hooks for the M4 blast radius (a read-only map
   from the repo index) and the earlier PRs that touched the same files. */
"use client";

import { useQuery } from "@tanstack/react-query";
import type { BlastRadius, PriorPrsResponse } from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";

export function useBlastRadius(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.blastRadius(prId),
    queryFn: () => api.get<BlastRadius>(`/pulls/${prId}/blast`),
    enabled: !!prId,
  });
}

/** Pass a null id until the list is wanted: the route costs many GitHub calls. */
export function usePriorPrs(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.priorPrs(prId),
    queryFn: () => api.get<PriorPrsResponse>(`/pulls/${prId}/prior`),
    enabled: !!prId,
  });
}
