/* hooks/skills.ts — TanStack Query hooks for the Skills domain (M2).
   The ONLY place components get skill data from (FUA-D1). */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { agentSkillsKeys } from "./agents";
import type {
  Skill,
  SkillImportPreview,
  SkillImportRequest,
  SkillInput,
  SkillPatch,
  SkillStats,
  SkillVersion,
} from "@devdigest/shared";

// ---- Query-key factory (FUA-D2) ----
export const skillsKeys = {
  all: ["skills"] as const,
  list: () => ["skills", "list"] as const,
  detail: (id: string) => ["skills", "detail", id] as const,
  versions: (id: string) => ["skills", "versions", id] as const,
  stats: (id: string) => ["skills", "stats", id] as const,
};

// ---- Queries ----
export function useSkills() {
  return useQuery({
    queryKey: skillsKeys.list(),
    queryFn: () => api.get<Skill[]>("/skills"),
  });
}

export function useSkill(id: string | null | undefined) {
  return useQuery({
    queryKey: skillsKeys.detail(id ?? ""),
    queryFn: () => api.get<Skill>(`/skills/${id}`),
    enabled: !!id,
  });
}

export function useSkillVersions(id: string | null | undefined) {
  return useQuery({
    queryKey: skillsKeys.versions(id ?? ""),
    queryFn: () => api.get<SkillVersion[]>(`/skills/${id}/versions`),
    enabled: !!id,
  });
}

/** Prompt block + tokens, linking agents and runs that used the skill (Preview/Stats tabs). */
export function useSkillStats(id: string | null | undefined) {
  return useQuery({
    queryKey: skillsKeys.stats(id ?? ""),
    queryFn: () => api.get<SkillStats>(`/skills/${id}/stats`),
    enabled: !!id,
  });
}

// ---- Mutations: invalidation lives HERE (FUA-D3) ----
export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SkillInput) => api.post<Skill>("/skills", input),
    onSuccess: (skill) => {
      qc.setQueryData(skillsKeys.detail(skill.id), skill);
      return qc.invalidateQueries({ queryKey: skillsKeys.list() });
    },
  });
}

export interface UpdateSkillInput {
  id: string;
  patch: SkillPatch;
}

export function useUpdateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateSkillInput) => api.put<Skill>(`/skills/${id}`, patch),
    onSuccess: (skill) => {
      qc.setQueryData(skillsKeys.detail(skill.id), skill);
      void qc.invalidateQueries({ queryKey: skillsKeys.versions(skill.id) });
      void qc.invalidateQueries({ queryKey: skillsKeys.stats(skill.id) });
      return qc.invalidateQueries({ queryKey: skillsKeys.list() });
    },
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: skillsKeys.detail(id) });
      // Links to agents cascade server-side.
      void qc.invalidateQueries({ queryKey: agentSkillsKeys.all });
      return qc.invalidateQueries({ queryKey: skillsKeys.list() });
    },
  });
}

/** Parse an uploaded .md / .zip into a preview. Persists nothing. */
export function usePreviewSkillImport() {
  return useMutation({
    mutationFn: (req: SkillImportRequest) => api.post<SkillImportPreview>("/skills/import/preview", req),
  });
}
