/* hooks/skills.ts — React Query hooks for the Skills Lab (M3): skills CRUD, versions,
   import preview, and the ordered skill links of one agent. */
"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  AgentSkill,
  CreateSkillInput,
  Skill,
  SkillImportPreview,
  SkillImportRequest,
  SkillVersion,
  UpdateSkillInput,
} from "@devdigest/shared";
import { api } from "../api";

/** One factory for the skills domain: generic → specific, so a prefix invalidates a branch.
 *  An agent's links live under `skills` too: a skill change (enabled, name) refreshes them. */
export const skillKeys = {
  all: ["skills"] as const,
  list: () => [...skillKeys.all, "list"] as const,
  detail: (id: string) => [...skillKeys.all, "detail", id] as const,
  versions: (id: string) => [...skillKeys.all, "versions", id] as const,
  byAgent: (agentId: string) => [...skillKeys.all, "agent", agentId] as const,
};

// Agent keys are still inline arrays in hooks/agents.ts; keep these in sync with it.
const AGENTS_LIST_KEY = ["agents"] as const;
const agentDetailKey = (id: string) => ["agent", id] as const;

/** Skill counts (`Agent.skill_count`, `Skill.agent_count`) change with links and deletes. */
function invalidateCounts(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: AGENTS_LIST_KEY });
  void qc.invalidateQueries({ queryKey: skillKeys.list() });
}

export function useSkills() {
  return useQuery({
    queryKey: skillKeys.list(),
    queryFn: () => api.get<Skill[]>("/skills"),
  });
}

export function useSkill(id: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.detail(id ?? ""),
    queryFn: () => api.get<Skill>(`/skills/${id}`),
    enabled: !!id,
  });
}

export function useSkillVersions(id: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.versions(id ?? ""),
    queryFn: () => api.get<SkillVersion[]>(`/skills/${id}/versions`),
    enabled: !!id,
  });
}

export function useCreateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSkillInput) => api.post<Skill>("/skills", input),
    onSuccess: (skill) => {
      qc.setQueryData(skillKeys.detail(skill.id), skill);
      void qc.invalidateQueries({ queryKey: skillKeys.list() });
    },
  });
}

export interface UpdateSkillVars {
  id: string;
  patch: UpdateSkillInput;
}

/** Edits metadata or body (a changed body bumps the version) or flips the global `enabled` switch. */
export function useUpdateSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateSkillVars) => api.put<Skill>(`/skills/${id}`, patch),
    onSuccess: (skill) => {
      qc.setQueryData(skillKeys.detail(skill.id), skill);
      // list, versions and every agent's links (name / enabled) under one prefix
      void qc.invalidateQueries({ queryKey: skillKeys.all });
    },
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/skills/${id}`),
    onSuccess: (_d, id) => {
      qc.removeQueries({ queryKey: skillKeys.detail(id) });
      qc.removeQueries({ queryKey: skillKeys.versions(id) });
      // links cascade: agents lose the skill
      void qc.invalidateQueries({ queryKey: skillKeys.all });
      void qc.invalidateQueries({ queryKey: AGENTS_LIST_KEY });
    },
  });
}

/** Parses an uploaded file on the server and returns a draft. Saves nothing. */
export function useSkillImportPreview() {
  return useMutation({
    mutationFn: (input: SkillImportRequest) =>
      api.post<SkillImportPreview>("/skills/import/preview", input),
  });
}

export function useAgentSkills(agentId: string | null | undefined) {
  return useQuery({
    queryKey: skillKeys.byAgent(agentId ?? ""),
    queryFn: () => api.get<AgentSkill[]>(`/agents/${agentId}/skills`),
    enabled: !!agentId,
  });
}

/** Build the optimistic link list for `skillIds` from what the cache already knows. */
export function optimisticLinks(
  agentId: string,
  skillIds: string[],
  previous: AgentSkill[],
  skills: Skill[],
): AgentSkill[] {
  const out: AgentSkill[] = [];
  skillIds.forEach((skillId, order) => {
    const linked = previous.find((l) => l.skill_id === skillId);
    if (linked) {
      out.push({ ...linked, order });
      return;
    }
    const sk = skills.find((x) => x.id === skillId);
    if (sk) {
      out.push({
        agent_id: agentId,
        skill_id: sk.id,
        order,
        name: sk.name,
        description: sk.description,
        type: sk.type,
        enabled: sk.enabled,
        version: sk.version,
      });
    }
  });
  return out;
}

interface SetAgentSkillsContext {
  previous: AgentSkill[] | undefined;
}

/** Replaces an agent's full ordered skill set. Optimistic; rolls back on error. */
export function useSetAgentSkills(agentId: string) {
  const qc = useQueryClient();
  const key = skillKeys.byAgent(agentId);
  return useMutation<AgentSkill[], Error, string[], SetAgentSkillsContext>({
    mutationFn: (skillIds) => api.post<AgentSkill[]>(`/agents/${agentId}/skills`, { skill_ids: skillIds }),
    onMutate: async (skillIds) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<AgentSkill[]>(key);
      const skills = qc.getQueryData<Skill[]>(skillKeys.list()) ?? [];
      qc.setQueryData<AgentSkill[]>(key, optimisticLinks(agentId, skillIds, previous ?? [], skills));
      return { previous };
    },
    onError: (_err, _ids, ctx) => {
      qc.setQueryData(key, ctx?.previous);
    },
    onSuccess: (links) => {
      qc.setQueryData(key, links);
    },
    onSettled: () => {
      // The server bumps the agent version and the counts change.
      void qc.invalidateQueries({ queryKey: key });
      void qc.invalidateQueries({ queryKey: agentDetailKey(agentId) });
      invalidateCounts(qc);
    },
  });
}
