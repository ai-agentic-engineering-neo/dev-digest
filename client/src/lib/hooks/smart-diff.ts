/* hooks/smart-diff.ts — TanStack Query hook for a PR's Smart Diff (files grouped by role).
   The ONLY place components get Smart Diff data from (FUA-D1). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import type { SmartDiffResponse } from "@devdigest/shared";

// ---- Query-key factory (FUA-D2) ----
export const smartDiffKeys = {
  all: ["smart-diff"] as const,
  pull: (prId: string) => ["smart-diff", prId] as const,
};

// ---- Queries ----
/** The PR's files grouped by role + finding lines. Never triggers a model call; staleTime 0 so the Files tab refetches on mount after a run finished on another tab. */
export function useSmartDiff(prId: string | null | undefined) {
  return useQuery({
    queryKey: smartDiffKeys.pull(prId ?? ""),
    queryFn: () => api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`),
    enabled: !!prId,
    staleTime: 0,
  });
}
