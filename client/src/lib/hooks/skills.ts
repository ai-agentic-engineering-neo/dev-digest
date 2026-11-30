/* hooks/skills.ts — React Query hooks for skills and agent ↔ skill links. */
"use client";

import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "../api";
import type { AgentSkillLink, Skill } from "@devdigest/shared";

export type SkillInput = Pick<Skill, "name" | "description" | "type" | "body">;
export type CreateSkillInput = SkillInput & { source: "manual" | "imported_file" };
export type SkillLinkInput = Pick<AgentSkillLink, "skill_id" | "enabled">;

/** Agents are invalidated too: their `skill_count` depends on skills. */
function invalidateSkills(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ["skills"] });
  qc.invalidateQueries({ queryKey: ["agents"] });
}

export function useSkills() {
  return useQuery({
    queryKey: ["skills"],
    queryFn: () => api.get<Skill[]>("/skills"),
  });
}

export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => api.post<Skill>("/skills", input),
    onSuccess: () => invalidateSkills(qc),
  });
}

export function useUpdateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<SkillInput & { enabled: boolean }> }) =>
      api.put<Skill>(`/skills/${id}`, patch),
    onSuccess: () => invalidateSkills(qc),
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: () => {
      invalidateSkills(qc);
      qc.invalidateQueries({ queryKey: ["agent-skills"] });
    },
  });
}

export function useAgentSkills(agentId: string) {
  return useQuery({
    queryKey: ["agent-skills", agentId],
    queryFn: () => api.get<AgentSkillLink[]>(`/agents/${agentId}/skills`),
  });
}

/**
 * Save the agent's whole ordered skill list. Optimistic, so quick successive
 * edits build on each other; `scope` sends them to the server one at a time.
 */
export function useSetAgentSkills(agentId: string) {
  const qc = useQueryClient();
  const key = ["agent-skills", agentId];
  return useMutation({
    mutationKey: key,
    scope: { id: `agent-skills:${agentId}` },
    mutationFn: (skills: SkillLinkInput[]) =>
      api.post<AgentSkillLink[]>(`/agents/${agentId}/skills`, { skills }),
    onMutate: (skills) => {
      void qc.cancelQueries({ queryKey: key });
      qc.setQueryData<AgentSkillLink[]>(
        key,
        skills.map((l, order) => ({ ...l, order, agent_id: agentId })),
      );
    },
    onSettled: () => {
      // Refetch only after the last queued save, or it would undo the newer optimistic state.
      if (qc.isMutating({ mutationKey: key }) > 1) return;
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["agents"] });
    },
  });
}
