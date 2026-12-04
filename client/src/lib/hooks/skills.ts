/* hooks/skills.ts — React Query hooks for the M2 Skills page and the agent
   editor's Skills tab (link / enable / reorder). */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type {
  AgentSkillLink,
  CreateSkillInput,
  Skill,
  SkillImportPreview,
  SkillImportRequest,
  SkillVersion,
  SkillVersionSummary,
  UpdateSkillInput,
} from "@devdigest/shared";

export const skillKeys = {
  all: ["skills"] as const,
  one: (id: string | null | undefined) => ["skill", id] as const,
  versions: (id: string | null | undefined) => ["skill-versions", id] as const,
  version: (id: string | null | undefined, v: number | null | undefined) =>
    ["skill-version", id, v] as const,
  agentLinks: (agentId: string | null | undefined) => ["agent-skills", agentId] as const,
};

export function useSkills() {
  return useQuery({
    queryKey: skillKeys.all,
    queryFn: () => api.get<Skill[]>("/skills"),
  });
}

export function useSkill(id: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.one(id),
    queryFn: () => api.get<Skill>(`/skills/${id}`),
    enabled: !!id,
  });
}

export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => api.post<Skill>("/skills", input),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: skillKeys.all });
      qc.setQueryData(skillKeys.one(data.id), data);
    },
  });
}

export function useUpdateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateSkillInput }) =>
      api.put<Skill>(`/skills/${id}`, patch),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: skillKeys.all });
      qc.invalidateQueries({ queryKey: skillKeys.versions(data.id) });
      // A skill's name/type/enabled show up in every agent's Skills tab.
      qc.invalidateQueries({ queryKey: ["agent-skills"] });
      qc.setQueryData(skillKeys.one(data.id), data);
    },
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: skillKeys.all });
      qc.invalidateQueries({ queryKey: ["agent-skills"] });
      qc.invalidateQueries({ queryKey: ["agents"] });
      qc.removeQueries({ queryKey: skillKeys.one(id) });
    },
  });
}

export function useSkillVersions(id: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.versions(id),
    queryFn: () => api.get<SkillVersionSummary[]>(`/skills/${id}/versions`),
    enabled: !!id,
  });
}

export function useSkillVersion(id: string | null | undefined, version: number | null | undefined) {
  return useQuery({
    queryKey: skillKeys.version(id, version),
    queryFn: () => api.get<SkillVersion>(`/skills/${id}/versions/${version}`),
    enabled: !!id && version != null,
  });
}

/** Parse an uploaded .md/.zip into a skill core. Persists nothing. */
export function usePreviewSkillImport() {
  return useMutation({
    mutationFn: (input: SkillImportRequest) =>
      api.post<SkillImportPreview>("/skills/import/preview", input),
  });
}

export function useAgentSkills(agentId: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.agentLinks(agentId),
    queryFn: () => api.get<AgentSkillLink[]>(`/agents/${agentId}/skills`),
    enabled: !!agentId,
  });
}

export interface AgentSkillLinkInput {
  skill_id: string;
  enabled: boolean;
}

/**
 * Replace an agent's skill links. Order = array position (= prompt order).
 * Optimistic: the Skills tab reorders/toggles instantly, rolled back on error.
 */
export function useSetAgentSkills() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, links }: { agentId: string; links: AgentSkillLinkInput[] }) =>
      api.post<AgentSkillLink[]>(`/agents/${agentId}/skills`, { links }),
    onMutate: async ({ agentId, links }) => {
      const key = skillKeys.agentLinks(agentId);
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<AgentSkillLink[]>(key);
      if (prev) {
        const byId = new Map(prev.map((l) => [l.skill_id, l]));
        const next = links.flatMap((l, order) => {
          const old = byId.get(l.skill_id);
          return old ? [{ ...old, order, enabled: l.enabled }] : [];
        });
        qc.setQueryData(key, next);
      }
      return { prev, key };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(ctx.key, ctx.prev);
    },
    onSettled: (_d, _e, { agentId }) => {
      qc.invalidateQueries({ queryKey: skillKeys.agentLinks(agentId) });
      qc.invalidateQueries({ queryKey: ["agents"] });
      qc.invalidateQueries({ queryKey: ["agent", agentId] });
      qc.invalidateQueries({ queryKey: skillKeys.all });
    },
  });
}
