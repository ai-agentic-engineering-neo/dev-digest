/* hooks/skills.ts — React Query hooks for /skills (M2) and the agent ↔ skill links. */
"use client";

import React from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  AgentSkillLink,
  CountTokensResult,
  CreateSkillInput,
  Skill,
  SkillImportInput,
  SkillImportPreview,
  SkillImportPreviewInput,
  SkillListItem,
  SkillStats,
  SkillVersion,
  UpdateSkillInput,
} from "@devdigest/shared";

/** Pause in typing after which the token count is requested. */
export const TOKEN_COUNT_DEBOUNCE_MS = 400;
/** `CountTokensInput.text` limit of the API. */
const TOKEN_COUNT_MAX_CHARS = 100_000;

export const skillKeys = {
  list: ["skills"] as const,
  details: ["skill"] as const,
  detail: (id: string) => ["skill", id] as const,
  versions: (id: string) => ["skill-versions", id] as const,
  allStats: ["skill-stats"] as const,
  stats: (id: string) => ["skill-stats", id] as const,
  tokens: (text: string) => ["skill-tokens", text] as const,
  allAgentLinks: ["agent-skills"] as const,
  agentLinks: (agentId: string) => ["agent-skills", agentId] as const,
};

export function useSkills() {
  return useQuery({
    queryKey: skillKeys.list,
    queryFn: () => api.get<SkillListItem[]>("/skills"),
  });
}

export function useSkill(id: string) {
  return useQuery({
    queryKey: skillKeys.detail(id),
    queryFn: () => api.get<Skill>(`/skills/${id}`),
  });
}

export function useSkillVersions(id: string) {
  return useQuery({
    queryKey: skillKeys.versions(id),
    queryFn: () => api.get<SkillVersion[]>(`/skills/${id}/versions`),
  });
}

export function useSkillStats(id: string) {
  return useQuery({
    queryKey: skillKeys.stats(id),
    queryFn: () => api.get<SkillStats>(`/skills/${id}/stats`),
  });
}

/** Put a saved skill into the cache and refresh everything derived from it. */
function useStoreSkill() {
  const qc = useQueryClient();
  return (skill: Skill) => {
    qc.setQueryData(skillKeys.detail(skill.id), skill);
    void qc.invalidateQueries({ queryKey: skillKeys.list });
    void qc.invalidateQueries({ queryKey: skillKeys.versions(skill.id) });
  };
}

export function useCreateSkill() {
  const store = useStoreSkill();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => api.post<Skill>("/skills", input),
    onSuccess: store,
  });
}

export function useUpdateSkill() {
  const store = useStoreSkill();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateSkillInput }) =>
      api.put<Skill>(`/skills/${id}`, patch),
    onSuccess: store,
  });
}

/**
 * The list's enabled switch: optimistic, one request at a time (so the server applies the clicks in
 * order), and the cache is reconciled only after the last pending request.
 */
export function useToggleSkill() {
  const qc = useQueryClient();
  const mutationKey = ["toggle-skill"];
  const { mutate } = useMutation({
    mutationKey,
    scope: { id: "toggle-skill" },
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      api.put<Skill>(`/skills/${id}`, { enabled }),
    onSettled: () => {
      if (qc.isMutating({ mutationKey }) > 1) return;
      void qc.invalidateQueries({ queryKey: skillKeys.list });
      void qc.invalidateQueries({ queryKey: skillKeys.details });
    },
  });

  return React.useCallback(
    async (id: string, enabled: boolean) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: skillKeys.list }),
        qc.cancelQueries({ queryKey: skillKeys.detail(id) }),
      ]);
      qc.setQueryData<SkillListItem[]>(skillKeys.list, (list) =>
        list?.map((sk) => (sk.id === id ? { ...sk, enabled } : sk)),
      );
      qc.setQueryData<Skill>(skillKeys.detail(id), (sk) => (sk ? { ...sk, enabled } : sk));
      mutate({ id, enabled });
    },
    [qc, mutate],
  );
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: (_d, id) => {
      qc.setQueryData<SkillListItem[]>(skillKeys.list, (list) => list?.filter((sk) => sk.id !== id));
      qc.removeQueries({ queryKey: skillKeys.detail(id) });
      qc.removeQueries({ queryKey: skillKeys.versions(id) });
      qc.removeQueries({ queryKey: skillKeys.stats(id) });
      void qc.invalidateQueries({ queryKey: skillKeys.list });
      // Deleting detaches the skill from every agent.
      void qc.invalidateQueries({ queryKey: skillKeys.allAgentLinks });
      void qc.invalidateQueries({ queryKey: ["agents"] });
      void qc.invalidateQueries({ queryKey: ["agent"] });
    },
  });
}

export function useRestoreSkillVersion() {
  const store = useStoreSkill();
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      api.post<Skill>(`/skills/${id}/versions/${version}/restore`),
    onSuccess: store,
  });
}

/** Parse an uploaded file into a preview. Saves nothing. */
export function useSkillImportPreview() {
  return useMutation({
    mutationFn: (input: SkillImportPreviewInput) =>
      api.post<SkillImportPreview>("/skills/import/preview", input),
  });
}

export function useImportSkill() {
  const store = useStoreSkill();
  return useMutation({
    mutationFn: (input: SkillImportInput) => api.post<Skill>("/skills/import", input),
    onSuccess: store,
  });
}

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** Token count of a skill body (server tokenizer, debounced). `undefined` until known. */
export function useSkillTokens(text: string): number | undefined {
  const debounced = useDebounced(text, TOKEN_COUNT_DEBOUNCE_MS);
  const countable = debounced.length > 0 && debounced.length <= TOKEN_COUNT_MAX_CHARS;
  const { data } = useQuery({
    queryKey: skillKeys.tokens(debounced),
    queryFn: () => api.post<CountTokensResult>("/skills/count-tokens", { text: debounced }),
    enabled: countable,
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
    placeholderData: keepPreviousData,
  });
  if (text.length === 0) return 0;
  return data?.tokens;
}

// ---- agent ↔ skill links ----

export function useAgentSkills(agentId: string) {
  return useQuery({
    queryKey: skillKeys.agentLinks(agentId),
    queryFn: () => api.get<AgentSkillLink[]>(`/agents/${agentId}/skills`),
  });
}

/** Linked skill ids in prompt order. */
export function linkedSkillIds(links: readonly AgentSkillLink[]): string[] {
  return [...links].sort((a, b) => a.order - b.order).map((l) => l.skill_id);
}

/**
 * Change the ordered set of an agent's skills. The change is a function of the *latest* ids, so rapid
 * clicks stack instead of overwriting each other; the cache is updated at once; requests run one at a
 * time (each sends the full list) and the server state is re-read only after the last one.
 */
export function useChangeAgentSkills(agentId: string) {
  const qc = useQueryClient();
  const mutationKey = ["set-agent-skills", agentId];
  const { mutate } = useMutation({
    mutationKey,
    scope: { id: `set-agent-skills:${agentId}` },
    mutationFn: (skillIds: string[]) =>
      api.post<AgentSkillLink[]>(`/agents/${agentId}/skills`, { skill_ids: skillIds }),
    onSettled: () => {
      if (qc.isMutating({ mutationKey }) > 1) return;
      void qc.invalidateQueries({ queryKey: skillKeys.agentLinks(agentId) });
      void qc.invalidateQueries({ queryKey: ["agents"] });
      void qc.invalidateQueries({ queryKey: ["agent", agentId] });
      void qc.invalidateQueries({ queryKey: skillKeys.list });
      void qc.invalidateQueries({ queryKey: skillKeys.allStats });
    },
  });

  return async (change: (ids: string[]) => string[]) => {
    const queryKey = skillKeys.agentLinks(agentId);
    await qc.cancelQueries({ queryKey });
    const current = linkedSkillIds(qc.getQueryData<AgentSkillLink[]>(queryKey) ?? []);
    const next = change(current);
    if (next.length === current.length && next.every((id, i) => id === current[i])) return;
    qc.setQueryData<AgentSkillLink[]>(
      queryKey,
      next.map((skill_id, order) => ({ agent_id: agentId, skill_id, order })),
    );
    mutate(next);
  };
}
