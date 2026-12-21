import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AGENTS_QUERY_KEY } from "@/lib/hooks/agents";
import { getAgentSkillsQueryOptions } from "./queries";
import { setAgentSkills } from "./service";

interface IUseSetAgentSkillsOptions {
  /** Runs after the list is saved, e.g. to refresh the skills list (agent counts). */
  onSaved?: () => void;
}

/** Replaces an agent's whole skill list (order, per-agent switches). */
export function useSetAgentSkills({ onSaved }: IUseSetAgentSkillsOptions = {}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: setAgentSkills,
    onSuccess: (agentSkills, { agentId }) => {
      queryClient.setQueryData(getAgentSkillsQueryOptions(agentId).queryKey, agentSkills);
      // The agents list embeds skill counts.
      queryClient.invalidateQueries({ queryKey: AGENTS_QUERY_KEY });
      onSaved?.();
    },
  });
}
