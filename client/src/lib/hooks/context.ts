/* hooks/context.ts — React Query hooks for project context documents: the
   repository listing, one file's content, and the ordered list of documents
   attached to an agent or a skill for a repository. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AgentContextAttachment,
  ContextAttachment,
  ContextFileContent,
  ContextListing,
} from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";

export function useRepoContextDocs(repoId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.contextDocs(repoId),
    queryFn: () => api.get<ContextListing>(`/repos/${repoId}/context`),
    enabled: !!repoId,
  });
}

export function useContextFile(repoId: string | null | undefined, path: string | null) {
  return useQuery({
    queryKey: queryKeys.contextFile(repoId, path),
    queryFn: () =>
      api.get<ContextFileContent>(`/repos/${repoId}/context/file?path=${encodeURIComponent(path ?? "")}`),
    enabled: !!repoId && !!path,
  });
}

export function useAgentContext(agentId: string | null | undefined, repoId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.agentContext(agentId, repoId),
    queryFn: () =>
      api.get<AgentContextAttachment>(`/agents/${agentId}/context?repoId=${encodeURIComponent(repoId ?? "")}`),
    enabled: !!agentId && !!repoId,
  });
}

export function useSkillContext(skillId: string | null | undefined, repoId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.skillContext(skillId, repoId),
    queryFn: () =>
      api.get<ContextAttachment>(`/skills/${skillId}/context?repoId=${encodeURIComponent(repoId ?? "")}`),
    enabled: !!skillId && !!repoId,
  });
}

export interface SetContextVars {
  ownerId: string;
  repoId: string;
  paths: string[];
}

/** Replace an agent's attached documents for a repo. Optimistic; restored on error (the panel shows it inline). */
export function useSetAgentContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ownerId, repoId, paths }: SetContextVars) =>
      api.put<AgentContextAttachment>(`/agents/${ownerId}/context?repoId=${encodeURIComponent(repoId)}`, { paths }),
    onMutate: async ({ ownerId, repoId, paths }) => {
      const key = queryKeys.agentContext(ownerId, repoId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<AgentContextAttachment>(key);
      if (previous) qc.setQueryData<AgentContextAttachment>(key, { ...previous, paths });
      return { previous };
    },
    onError: (_e, { ownerId, repoId }, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.agentContext(ownerId, repoId), ctx.previous);
    },
    onSettled: (_d, _e, { ownerId, repoId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.agentContext(ownerId, repoId) });
      qc.invalidateQueries({ queryKey: queryKeys.agent(ownerId) });
    },
    meta: { errorUi: "inline" },
  });
}

/** Replace a skill's attached documents for a repo. Same optimistic contract as the agent's. */
export function useSetSkillContext() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ownerId, repoId, paths }: SetContextVars) =>
      api.put<ContextAttachment>(`/skills/${ownerId}/context?repoId=${encodeURIComponent(repoId)}`, { paths }),
    onMutate: async ({ ownerId, repoId, paths }) => {
      const key = queryKeys.skillContext(ownerId, repoId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ContextAttachment>(key);
      if (previous) qc.setQueryData<ContextAttachment>(key, { ...previous, paths });
      return { previous };
    },
    onError: (_e, { ownerId, repoId }, ctx) => {
      if (ctx?.previous) qc.setQueryData(queryKeys.skillContext(ownerId, repoId), ctx.previous);
    },
    onSettled: (_d, _e, { ownerId, repoId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.skillContext(ownerId, repoId) });
      // Agents inherit a skill's documents.
      qc.invalidateQueries({ queryKey: queryKeys.agentContextAll() });
    },
    meta: { errorUi: "inline" },
  });
}
