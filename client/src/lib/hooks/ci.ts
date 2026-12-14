/* hooks/ci.ts — React Query hooks for "Export agent to CI": per-agent CI overview,
   export wizard (preview / install), config update and the CI Runs list + refresh.
   No query-level retry on HTTP errors; only network failures (status 0) retry. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type {
  CiAgentOverview,
  CiExport,
  CiInstallInputBody,
  CiPreview,
  CiPreviewInputBody,
  CiRefreshResult,
  CiRunsPage,
  CiRunStatus,
  CiUpdateResult,
} from "@devdigest/shared";

export interface CiRunsFilter {
  repo?: string;
  agent_id?: string;
  status?: CiRunStatus;
  page?: number;
}

export const ciKeys = {
  overview: (agentId: string | null | undefined) => ["ci", agentId] as const,
  runsAll: ["ci-runs"] as const,
  runs: (query: CiRunsFilter) => ["ci-runs", query] as const,
};

/** Network failures retry twice; every HTTP answer is final. */
function retryNetworkOnly(failureCount: number, error: unknown): boolean {
  return error instanceof ApiError && error.status === 0 && failureCount < 2;
}

/** Querystring of the set filters only (page defaults to 1 server-side). */
export function runsQueryString(query: CiRunsFilter): string {
  const sp = new URLSearchParams();
  if (query.repo) sp.set("repo", query.repo);
  if (query.agent_id) sp.set("agent_id", query.agent_id);
  if (query.status) sp.set("status", query.status);
  if (query.page && query.page > 1) sp.set("page", String(query.page));
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export function useCiOverview(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ciKeys.overview(agentId),
    queryFn: () => api.get<CiAgentOverview>(`/agents/${agentId}/ci`),
    enabled: !!agentId,
    retry: retryNetworkOnly,
  });
}

export function useCiPreview() {
  return useMutation({
    mutationFn: ({ agentId, body }: { agentId: string; body: CiPreviewInputBody }) =>
      api.post<CiPreview>(`/agents/${agentId}/export-ci/preview`, body),
  });
}

export function useCiInstall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, body }: { agentId: string; body: CiInstallInputBody }) =>
      api.post<CiExport>(`/agents/${agentId}/export-ci`, body),
    onSuccess: (_d, { agentId }) => {
      qc.invalidateQueries({ queryKey: ciKeys.overview(agentId) });
      qc.invalidateQueries({ queryKey: ciKeys.runsAll });
    },
  });
}

export function useCiUpdate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (agentId: string) => api.post<CiUpdateResult>(`/agents/${agentId}/ci/update`),
    onSuccess: (_d, agentId) => qc.invalidateQueries({ queryKey: ciKeys.overview(agentId) }),
  });
}

export function useCiRuns(query: CiRunsFilter) {
  return useQuery({
    queryKey: ciKeys.runs(query),
    queryFn: () => api.get<CiRunsPage>(`/ci/runs${runsQueryString(query)}`),
    retry: retryNetworkOnly,
  });
}

export function useCiRefresh() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<CiRefreshResult>("/ci/runs/refresh"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ciKeys.runsAll });
      qc.invalidateQueries({ queryKey: ["ci"] });
    },
  });
}
