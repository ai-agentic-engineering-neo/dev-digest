/* hooks/smart-diff.ts — React Query hook for the M3 Smart Diff: each file's
   role and the group order of a pull request. Never triggers an LLM call. */
"use client";

import { useQuery } from "@tanstack/react-query";
import type { SmartDiff } from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";
import { smartDiffRetryDelay } from "../smart-diff";

/**
 * Roles of the PR's files. A run does not change roles, so nothing invalidates
 * this; a new head commit changes the key. The server classifies the files it
 * has stored, which a just-synced PR may not have yet: while the answer misses
 * some of `paths`, it is asked again a few times.
 */
export function useSmartDiff(
  prId: string | null | undefined,
  headSha: string | null | undefined,
  paths: string[],
) {
  return useQuery({
    queryKey: queryKeys.smartDiff(prId, headSha),
    queryFn: () => api.get<SmartDiff>(`/pulls/${prId}/smart-diff`),
    enabled: !!prId,
    refetchInterval: (query) => smartDiffRetryDelay(query.state.data, paths, query.state.dataUpdateCount),
  });
}
