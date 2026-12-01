/* hooks/smart-diff.ts — React Query hook for the M4 Smart Diff: a PR's changed files
   grouped by role (core → tests → wiring → docs → boilerplate). Not re-exported from the
   hooks barrel: import from "@/lib/hooks/smart-diff". */
"use client";

import { useQuery } from "@tanstack/react-query";
import type { SmartDiffResponse } from "@devdigest/shared";
import { api } from "../api";

/** One factory for the smart-diff domain: generic → specific, so a prefix invalidates a branch. */
export const smartDiffKeys = {
  all: ["smart-diff"] as const,
  pr: (prId: string) => [...smartDiffKeys.all, "pr", prId] as const,
};

/** Role groups of a PR's files, with the lines that carry findings. */
export function useSmartDiff(prId: string | null | undefined) {
  return useQuery({
    queryKey: smartDiffKeys.pr(prId ?? ""),
    queryFn: () => api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`),
    enabled: !!prId,
  });
}
