/* hooks/blast.ts — TanStack Query hooks for a PR's blast radius + prior PRs (M4).
   The ONLY place components get blast data from (FUA-D1). */
"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { BlastRadiusResponse, PriorPrsResponse } from "@devdigest/shared";
import { repoIntelKeys, useRepoIntelStatus } from "./repo-intel";

// ---- Query-key factory (FUA-D2) ----
export const blastKeys = {
  all: ["blast"] as const,
  pull: (prId: string) => ["blast", prId] as const,
  history: (prId: string) => ["blast", prId, "history"] as const,
};

/** Stale time of the prior-PRs list (GitHub-backed). */
const PRIOR_PRS_STALE_MS = 5 * 60_000;
/** Give up waiting for a resync after this long (JobRunner hard limit is 120 s). */
export const RESYNC_POLL_TIMEOUT_MS = 130_000;

// ---- Queries ----
/** Impact map of a PR, read from the repo-intel index (never calls a model). */
export function useBlastRadius(prId: string | null | undefined) {
  return useQuery({
    queryKey: blastKeys.pull(prId ?? ""),
    queryFn: () => api.get<BlastRadiusResponse>(`/pulls/${prId}/blast`),
    enabled: !!prId,
  });
}

/** Merged PRs that touched the same files (GitHub-backed; may be unavailable). */
export function usePriorPrs(prId: string | null | undefined) {
  return useQuery({
    queryKey: blastKeys.history(prId ?? ""),
    queryFn: () => api.get<PriorPrsResponse>(`/pulls/${prId}/history`),
    enabled: !!prId,
    staleTime: PRIOR_PRS_STALE_MS,
    retry: false,
  });
}

// ---- Mutations: cache updates live HERE, never in components (FUA-D3) ----
export type ResyncState = "idle" | "running" | "done" | "failed" | "timeout";

/**
 * Start a repo resync, poll the index state until it is rewritten, then refetch the
 * blast map. Completion = the index row's `updatedAt` moves past the start time.
 */
export function useResyncBlast(
  repoId: string | null | undefined,
  prId: string | null | undefined,
): { resync: () => void; state: ResyncState } {
  const qc = useQueryClient();
  const [state, setState] = useState<ResyncState>("idle");
  const startedAt = useRef(0);
  const mutation = useMutation({
    mutationFn: () => api.post<{ status: string }>(`/repos/${repoId}/resync`),
    onSuccess: () => {
      startedAt.current = Date.now();
      setState("running");
    },
    onError: () => setState("failed"),
  });
  const { data: indexState } = useRepoIntelStatus(repoId, state === "running");
  const updatedAt = indexState?.updatedAt;

  useEffect(() => {
    if (state !== "running") return;
    if (updatedAt && Date.parse(updatedAt) > startedAt.current) {
      qc.invalidateQueries({ queryKey: blastKeys.pull(prId ?? "") });
      qc.invalidateQueries({ queryKey: repoIntelKeys.state(repoId ?? "") });
      setState("done");
      return;
    }
    const left = RESYNC_POLL_TIMEOUT_MS - (Date.now() - startedAt.current);
    if (left <= 0) {
      setState("timeout");
      return;
    }
    const timer = setTimeout(() => setState("timeout"), left);
    return () => clearTimeout(timer);
  }, [state, updatedAt, qc, prId, repoId]);

  return { resync: () => mutation.mutate(), state };
}
