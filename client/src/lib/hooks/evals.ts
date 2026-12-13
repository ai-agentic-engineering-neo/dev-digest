/* hooks/evals.ts — React Query hooks for the M6 eval pipeline: cases, runs
   (suite / one case / every agent), history, trend summary and dashboard.
   A run is polled every 2 s while it is `running`; when it ends the views that
   show its numbers are refreshed. Mutations render their errors inline. */
"use client";

import React from "react";
import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  EvalAgentSummary,
  EvalCase,
  EvalCaseDraft,
  EvalCaseInput,
  EvalCasePatch,
  EvalDashboard,
  EvalRunAllResult,
  EvalRunDetail,
  EvalRunSummary,
} from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";

/** How often a running eval run is re-read. */
export const EVAL_POLL_MS = 2000;

type Id = string | null | undefined;

function refreshAfterRun(qc: QueryClient, agentId: string) {
  qc.invalidateQueries({ queryKey: queryKeys.evalCases(agentId) });
  qc.invalidateQueries({ queryKey: queryKeys.evalRuns(agentId) });
  qc.invalidateQueries({ queryKey: queryKeys.evalSummaryAll() });
  qc.invalidateQueries({ queryKey: queryKeys.evalDashboard() });
}

export function useEvalCases(agentId: Id) {
  return useQuery({
    queryKey: queryKeys.evalCases(agentId),
    queryFn: () => api.get<EvalCase[]>(`/agents/${agentId}/eval-cases`),
    enabled: !!agentId,
  });
}

export function useEvalRuns(agentId: Id) {
  return useQuery({
    queryKey: queryKeys.evalRuns(agentId),
    queryFn: () => api.get<EvalRunSummary[]>(`/agents/${agentId}/eval-runs`),
    enabled: !!agentId,
  });
}

/** One run with its per-case results; re-read every 2 s while `poll` and `running`. */
export function useEvalRun(runId: Id, opts: { poll?: boolean } = {}) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.evalRun(runId),
    queryFn: () => api.get<EvalRunDetail>(`/eval-runs/${runId}`),
    enabled: !!runId,
    refetchInterval: opts.poll ? (q) => (q.state.data?.status === "running" ? EVAL_POLL_MS : false) : false,
  });
  const status = query.data?.status;
  const agentId = query.data?.agent_id;
  const previous = React.useRef(status);
  React.useEffect(() => {
    if (previous.current === "running" && status && status !== "running" && agentId) refreshAfterRun(qc, agentId);
    previous.current = status;
  }, [status, agentId, qc]);
  return query;
}

/** Several runs at once (run all agents); each polls until it ends. */
export function useEvalRunsPolling(runIds: string[]) {
  const qc = useQueryClient();
  const results = useQueries({
    queries: runIds.map((id) => ({
      queryKey: queryKeys.evalRun(id),
      queryFn: () => api.get<EvalRunDetail>(`/eval-runs/${id}`),
      refetchInterval: (q: { state: { data?: EvalRunDetail } }) =>
        q.state.data?.status === "running" ? EVAL_POLL_MS : (false as const),
    })),
  });
  const ended = results.filter((r) => r.data && r.data.status !== "running").length;
  React.useEffect(() => {
    if (ended > 0) qc.invalidateQueries({ queryKey: queryKeys.evalDashboard() });
  }, [ended, qc]);
  return results;
}

export function useEvalSummary(agentId: Id, days: number) {
  return useQuery({
    queryKey: queryKeys.evalSummary(agentId, days),
    queryFn: () => api.get<EvalAgentSummary>(`/evals/agents/${agentId}?days=${days}`),
    enabled: !!agentId,
  });
}

export function useEvalDashboard() {
  return useQuery({
    queryKey: queryKeys.evalDashboard(),
    queryFn: () => api.get<EvalDashboard>("/evals/dashboard"),
  });
}

/** Build an unsaved case draft from a triaged finding; saves nothing. */
export function useEvalCaseDraft() {
  return useMutation({
    mutationFn: (findingId: string) => api.post<EvalCaseDraft>(`/findings/${findingId}/eval-case-draft`),
    meta: { errorUi: "inline" },
  });
}

export function useCreateEvalCase(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EvalCaseInput) => api.post<EvalCase>(`/agents/${agentId}/eval-cases`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.evalCases(agentId) });
      qc.invalidateQueries({ queryKey: queryKeys.evalDashboard() });
    },
    meta: { errorUi: "inline" },
  });
}

export function useUpdateEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: EvalCasePatch }) => api.patch<EvalCase>(`/eval-cases/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.evalCasesAll() });
      qc.invalidateQueries({ queryKey: queryKeys.evalDashboard() });
    },
    meta: { errorUi: "inline" },
  });
}

export function useDeleteEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/eval-cases/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.evalCasesAll() });
      qc.invalidateQueries({ queryKey: queryKeys.evalDashboard() });
    },
  });
}

/** Run the agent over its active cases. */
export function useStartSuiteRun(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<EvalRunSummary>(`/agents/${agentId}/eval-runs`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.evalRuns(agentId) }),
    meta: { errorUi: "inline" },
  });
}

/** Run one case. */
export function useStartCaseRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (caseId: string) => api.post<EvalRunSummary>(`/eval-cases/${caseId}/run`),
    onSuccess: (run) => qc.invalidateQueries({ queryKey: queryKeys.evalRuns(run.agent_id) }),
    meta: { errorUi: "inline" },
  });
}

/** Run every agent that has active cases; the answer lists what started and what was skipped. */
export function useRunAllEvals() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<EvalRunAllResult>("/eval-runs/run-all"),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.evalDashboard() }),
    meta: { errorUi: "inline" },
  });
}
