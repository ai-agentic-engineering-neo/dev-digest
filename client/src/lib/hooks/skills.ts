/* hooks/skills.ts — React Query hooks for the Skills Lab page, the Agent
   Editor Skills tab, and the import-preview flow. */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { AgentSkillLink, Skill, SkillSource, SkillType } from "@devdigest/shared";

/** List DTO: the server appends a dynamically-counted `agent_count`. */
export interface SkillWithAgentCount extends Skill {
  agent_count: number;
}

/** Linked-agent row returned by `/skills/:id/agents` for the preview panel. */
export interface SkillLinkedAgent {
  agent_id: string;
  agent_name: string;
  order: number;
}

/** Preview returned by `/skills/import/preview` — editor pre-fills from this. */
export interface SkillImportPreview {
  parsed: {
    name: string;
    description: string;
    type: SkillType;
    body: string;
  };
  source: SkillSource;
  skippedFiles: string[];
  warnings: string[];
}

// ------------ reads -------------------------------------------------------

export function useSkills() {
  return useQuery({
    queryKey: ["skills"],
    queryFn: () => api.get<SkillWithAgentCount[]>("/skills"),
  });
}

export function useSkill(id: string | null | undefined) {
  return useQuery({
    queryKey: ["skill", id],
    queryFn: () => api.get<Skill>(`/skills/${id}`),
    enabled: !!id,
  });
}

export function useSkillAgents(id: string | null | undefined) {
  return useQuery({
    queryKey: ["skill", id, "agents"],
    queryFn: () => api.get<SkillLinkedAgent[]>(`/skills/${id}/agents`),
    enabled: !!id,
  });
}

// ------------ writes ------------------------------------------------------

export interface CreateSkillInput {
  name: string;
  description?: string;
  type: SkillType;
  source?: SkillSource;
  body: string;
  enabled?: boolean;
}

export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => api.post<Skill>("/skills", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["skills"] }),
  });
}

export interface UpdateSkillInput {
  id: string;
  patch: Partial<
    Pick<Skill, "name" | "description" | "type" | "body" | "enabled"> & { evidence_files: string[] | null }
  >;
}

export function useUpdateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateSkillInput) => api.put<Skill>(`/skills/${id}`, patch),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["skills"] });
      qc.setQueryData(["skill", data.id], data);
    },
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: ["skills"] });
      qc.removeQueries({ queryKey: ["skill", id] });
    },
  });
}

export function useImportSkillPreview() {
  // No cache invalidation: preview is side-effect-free; the follow-up
  // useCreateSkill() is what actually writes a row.
  return useMutation({
    mutationFn: (input: { filename: string; content: string }) =>
      api.post<SkillImportPreview>("/skills/import/preview", input),
  });
}

// ------------ agent ↔ skill link (agents module owns the write side) ------

export function useAgentSkills(agentId: string | null | undefined) {
  return useQuery({
    queryKey: ["agent", agentId, "skills"],
    queryFn: () => api.get<AgentSkillLink[]>(`/agents/${agentId}/skills`),
    enabled: !!agentId,
  });
}

export function useSetAgentSkills(agentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (skillIds: string[]) =>
      api.post<AgentSkillLink[]>(`/agents/${agentId}/skills`, { skill_ids: skillIds }),
    onSuccess: (data) => {
      // The link set changed → agent_count on every affected skill may differ.
      qc.setQueryData(["agent", agentId, "skills"], data);
      qc.invalidateQueries({ queryKey: ["skills"] });
    },
  });
}
