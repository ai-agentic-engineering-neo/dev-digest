/* hooks/ci.ts — React Query hooks for M6 Export to CI: installations, the file
   preview, export / zip / update, the CI runs list and its refresh. Mutations
   render their errors inline (the wizard and the tab show the server's reason). */
"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  Agent,
  CiExport,
  CiExportInputBody,
  CiInstallation,
  CiPreview,
  CiRefreshReport,
  CiRunList,
  CiRunsQuery,
  CiUpdateResult,
  CiFailOn,
} from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";

type Id = string | null | undefined;

function refreshCi(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: queryKeys.ciInstallationsAll() });
  qc.invalidateQueries({ queryKey: queryKeys.ciRunsAll() });
}

export function useCiInstallations(agentId: Id) {
  return useQuery({
    queryKey: queryKeys.ciInstallations(agentId),
    queryFn: () => api.get<CiInstallation[]>(`/agents/${agentId}/ci/installations`),
    enabled: !!agentId,
  });
}

/** The generated files for `options`; `null` options → no request. A new key per option set. */
export function useCiPreview(agentId: Id, options: CiExportInputBody | null) {
  return useQuery({
    queryKey: queryKeys.ciPreview(agentId, options),
    queryFn: () => api.post<CiPreview>(`/agents/${agentId}/ci/preview`, options),
    enabled: !!agentId && options != null,
    staleTime: Infinity,
    retry: false,
  });
}

export function useExportCi(agentId: Id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CiExportInputBody) => api.post<CiExport>(`/agents/${agentId}/export-ci`, body),
    onSuccess: () => refreshCi(qc),
    meta: { errorUi: "inline" },
  });
}

/** The zip of the generated files; the body carries the user's edits. */
export function useDownloadCiZip(agentId: Id) {
  return useMutation({
    mutationFn: (body: CiExportInputBody) => api.postBlob(`/agents/${agentId}/export-ci/zip`, body),
    meta: { errorUi: "inline" },
  });
}

export function useUpdateCiConfig(agentId: Id) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<CiUpdateResult>(`/agents/${agentId}/ci/update`),
    onSuccess: () => refreshCi(qc),
    meta: { errorUi: "inline" },
  });
}

/** Ingest finished runs from GitHub now (`manual`) or on the page's timer. */
export function useCiRefresh() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { manual: boolean }) => api.post<CiRefreshReport>("/ci/refresh", input),
    onSuccess: () => refreshCi(qc),
    meta: { errorUi: "inline" },
  });
}

/** `?period_days=…&agent_id=…` for the set fields only. */
function runsQueryString(query: Partial<CiRunsQuery>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value != null && value !== "") sp.set(key, String(value));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export function useCiRuns(query: Partial<CiRunsQuery>) {
  return useQuery({
    queryKey: queryKeys.ciRuns(query),
    queryFn: () => api.get<CiRunList>(`/ci/runs${runsQueryString(query)}`),
  });
}

/** Save the agent's "Fail CI on" (the same PUT as `useUpdateAgent`); installations then show outdated. */
export function useSetCiFailOn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ci_fail_on }: { id: string; ci_fail_on: CiFailOn }) =>
      api.put<Agent>(`/agents/${id}`, { ci_fail_on }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: queryKeys.agents() });
      qc.setQueryData(queryKeys.agent(data.id), data);
      qc.invalidateQueries({ queryKey: queryKeys.ciInstallations(data.id) });
    },
    meta: { errorUi: "inline" },
  });
}
