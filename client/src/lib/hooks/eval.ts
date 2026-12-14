/* hooks/eval.ts — React Query hooks for the eval pipeline: eval cases (agent
   "Evals" tab + case editor), runs (start / poll / cancel / compare) and the
   Eval Dashboard. All keys come from `evalKeys`. */
"use client";

import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import type {
  EvalCase,
  EvalCaseInput,
  EvalCasePatch,
  EvalCasePreview,
  EvalCompare,
  EvalDashboard,
  EvalPromoteResult,
  EvalRunAllResult,
  EvalRunDetail,
  EvalRunPage,
  EvalRunStarted,
  EvalRunStartInputType,
  FindingEvalLinks,
  EvalCaseFile,
  SkillEvalImportBodyInput,
  SkillEvalImportPreview,
  SkillEvalImportResult,
  SkillEvalOverview,
  SkillEvalRunStartInputType,
} from "@devdigest/shared";

export const evalKeys = {
  all: ["eval"] as const,
  preview: (findingId: string | null | undefined, scope: string) =>
    ["eval", "preview", findingId, scope] as const,
  links: (prId: string | null | undefined) => ["eval", "links", prId] as const,
  cases: (agentId: string | null | undefined) => ["eval", "cases", agentId] as const,
  skillCases: (skillId: string | null | undefined) => ["eval", "skill-cases", skillId] as const,
  skillOverview: (skillId: string | null | undefined) => ["eval", "skill-overview", skillId] as const,
  case: (id: string | null | undefined) => ["eval", "case", id] as const,
  runs: (agentId: string | null | undefined, since?: string, cursor?: string) =>
    ["eval", "runs", agentId, since ?? null, cursor ?? null] as const,
  run: (id: string | null | undefined) => ["eval", "run", id] as const,
  compare: (a: string | null | undefined, b: string | null | undefined) => ["eval", "compare", a, b] as const,
  dashboard: ["eval", "dashboard"] as const,
};

export const RUN_POLL_MS = 2000;

/** Poll while the run is still running. */
export function runRefetchInterval(status: string | undefined): number | false {
  return status === "running" ? RUN_POLL_MS : false;
}

/** Retry network failures, 5xx and 429 (3 times); every other HTTP answer is final. */
export function retryTransient(failureCount: number, error: unknown): boolean {
  if (failureCount >= 3) return false;
  if (!(error instanceof ApiError)) return true;
  return error.status === 0 || error.status === 429 || error.status >= 500;
}

// ---- Case creation from a finding ----
export function useEvalCasePreview(findingId: string | null | undefined, scope: "pr" | "file", enabled: boolean) {
  return useQuery({
    queryKey: evalKeys.preview(findingId, scope),
    queryFn: () => api.get<EvalCasePreview>(`/findings/${findingId}/eval-case/preview?scope=${scope}`),
    enabled: enabled && !!findingId,
    retry: false,
  });
}

export function useFindingEvalLinks(prId: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.links(prId),
    queryFn: () => api.get<FindingEvalLinks>(`/pulls/${prId}/eval-case-links`),
    enabled: !!prId,
  });
}

// ---- Cases ----
/** Whose cases: an agent's or a skill's. */
export type EvalCaseOwner = { kind: "agent" | "skill"; id: string };

const casesPath = (o: EvalCaseOwner) => `/${o.kind === "skill" ? "skills" : "agents"}/${o.id}/eval-cases`;

export function useEvalCases(owner: EvalCaseOwner | null | undefined) {
  return useQuery({
    queryKey: owner?.kind === "skill" ? evalKeys.skillCases(owner.id) : evalKeys.cases(owner?.id),
    queryFn: () => api.get<EvalCase[]>(casesPath(owner!)),
    enabled: !!owner?.id,
  });
}

export function useEvalCase(id: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.case(id),
    queryFn: () => api.get<EvalCase>(`/eval-cases/${id}`),
    enabled: !!id,
  });
}

export function useCreateEvalCase(owner: EvalCaseOwner) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EvalCaseInput) => api.post<EvalCase>(casesPath(owner), input),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

export function useUpdateEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: EvalCasePatch }) =>
      api.patch<EvalCase>(`/eval-cases/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

export function useDeleteEvalCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/eval-cases/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

// ---- Runs ----
export function useStartEvalRun(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EvalRunStartInputType) => api.post<EvalRunStarted>(`/agents/${agentId}/eval-runs`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

// ---- Skill evals ----
/** One request for everything the skill Evals tab shows. Polls while a run is running; keeps the
    last data when a poll fails and reports `connectionLost`. */
export function useSkillEvalOverview(skillId: string | null | undefined) {
  const q = useQuery({
    queryKey: evalKeys.skillOverview(skillId),
    queryFn: () => api.get<SkillEvalOverview>(`/skills/${skillId}/eval-overview`),
    enabled: !!skillId,
    retry: retryTransient,
    refetchInterval: (query) => (query.state.data?.running ? RUN_POLL_MS : false),
  });
  return { ...q, connectionLost: q.isError && q.data !== undefined };
}

export function useStartSkillEvalRun(skillId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SkillEvalRunStartInputType) =>
      api.post<EvalRunStarted>(`/skills/${skillId}/eval-runs`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

/** Nothing is persisted by a preview. */
export function usePreviewSkillCaseImport(skillId: string) {
  return useMutation({
    mutationFn: (body: SkillEvalImportBodyInput) =>
      api.post<SkillEvalImportPreview>(`/skills/${skillId}/eval-cases/import/preview`, body),
  });
}

export function useImportSkillCases(skillId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SkillEvalImportBodyInput) =>
      api.post<SkillEvalImportResult>(`/skills/${skillId}/eval-cases/import`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

/** Fetched on demand (the click on "Export cases"), never cached. */
export function useExportSkillCases(skillId: string) {
  return useMutation({
    mutationFn: () => api.get<EvalCaseFile[]>(`/skills/${skillId}/eval-cases/export`),
  });
}

/** Restore a run's frozen system prompt as the agent's current one (new agent version). */
export function usePromoteEvalRun(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ runId, expected_agent_version }: { runId: string; expected_agent_version: number }) =>
      api.post<EvalPromoteResult>(`/eval-runs/${runId}/promote`, { expected_agent_version }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["agents"] }),
        qc.invalidateQueries({ queryKey: ["agent", agentId] }),
        qc.invalidateQueries({ queryKey: ["agent-versions", agentId] }),
        qc.invalidateQueries({ queryKey: evalKeys.all }),
      ]),
  });
}

export function useRunAllEvals() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: EvalRunStartInputType) => api.post<EvalRunAllResult>("/eval-runs/run-all", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

export function useCancelEvalRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) => api.post<{ ok: boolean }>(`/eval-runs/${runId}/cancel`),
    onSuccess: () => qc.invalidateQueries({ queryKey: evalKeys.all }),
  });
}

export function useEvalRuns(agentId: string | null | undefined, since?: string, cursor?: string) {
  return useQuery({
    queryKey: evalKeys.runs(agentId, since, cursor),
    queryFn: () => {
      const sp = new URLSearchParams();
      if (since) sp.set("since", since);
      if (cursor) sp.set("cursor", cursor);
      const qs = sp.toString();
      return api.get<EvalRunPage>(`/agents/${agentId}/eval-runs${qs ? `?${qs}` : ""}`);
    },
    enabled: !!agentId,
    // keep progress live while a run of this agent is in flight
    refetchInterval: (query) =>
      query.state.data?.runs.some((r) => r.status === "running") ? RUN_POLL_MS : false,
  });
}

/** Refresh every eval query once a run stops running (cases carry the fresh last_result). */
export function useRefreshWhenRunEnds(running: boolean) {
  const qc = useQueryClient();
  const was = React.useRef(running);
  React.useEffect(() => {
    if (was.current && !running) qc.invalidateQueries({ queryKey: evalKeys.all });
    was.current = running;
  }, [running, qc]);
}

/** One run. Polls every 2 s while running; keeps the last data when a poll fails and
    reports `connectionLost` so the UI can say "Connection lost — retrying". */
export function useEvalRun(id: string | null | undefined) {
  const q = useQuery({
    queryKey: evalKeys.run(id),
    queryFn: () => api.get<EvalRunDetail>(`/eval-runs/${id}`),
    enabled: !!id,
    retry: retryTransient,
    refetchInterval: (query) => runRefetchInterval(query.state.data?.status),
  });
  return { ...q, connectionLost: q.isError && q.data !== undefined };
}

export function useEvalCompare(a: string | null | undefined, b: string | null | undefined) {
  return useQuery({
    queryKey: evalKeys.compare(a, b),
    queryFn: () => api.get<EvalCompare>(`/eval-runs/compare?a=${a}&b=${b}`),
    enabled: !!a && !!b,
    retry: false,
  });
}

export function useEvalDashboard() {
  const q = useQuery({
    queryKey: evalKeys.dashboard,
    queryFn: () => api.get<EvalDashboard>("/eval/dashboard"),
    refetchInterval: (query) =>
      query.state.data?.agents.some((a) => a.running_run_id) ? RUN_POLL_MS : false,
  });
  return q;
}
