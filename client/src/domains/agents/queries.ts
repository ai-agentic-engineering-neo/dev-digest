import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { AGENTS_QUERY_KEY } from "@/lib/hooks/agents";
import { fetchAgentSkills } from "./service";

/** Start of every agent-skills key; refreshes the lists of all agents at once. */
export function getAgentSkillsBaseKey() {
  return ["agent-skills"] as const;
}

export function getAgentSkillsQueryOptions(agentId: string) {
  return queryOptions({
    queryKey: [...getAgentSkillsBaseKey(), agentId],
    queryFn: () => {
      return fetchAgentSkills(agentId);
    },
    enabled: Boolean(agentId),
  });
}

/** The skills assigned to an agent, in prompt order. */
export function useAgentSkills(agentId: string) {
  return useQuery(getAgentSkillsQueryOptions(agentId));
}

/**
 * Marks every agent's skill list and the agents list (skill counts) stale.
 * Call it after a skill is changed or deleted, since agents embed skills.
 */
export function useInvalidateAgentSkills() {
  const queryClient = useQueryClient();

  return () => {
    queryClient.invalidateQueries({ queryKey: getAgentSkillsBaseKey() });
    queryClient.invalidateQueries({ queryKey: AGENTS_QUERY_KEY });
  };
}
