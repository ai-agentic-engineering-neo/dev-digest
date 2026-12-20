import { useMutation, useQueryClient } from "@tanstack/react-query";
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
      // ["agents"] is owned by src/lib/hooks/agents.ts (useAgents); it embeds skill counts.
      queryClient.invalidateQueries({ queryKey: ["agents"] });
      onSaved?.();
    },
  });
}
