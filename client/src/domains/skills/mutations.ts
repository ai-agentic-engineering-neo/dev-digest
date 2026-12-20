import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getSkillQueryOptions, getSkillsQueryOptions } from "./queries";
import { createSkill, deleteSkill, previewSkillImport, updateSkill } from "./service";

interface ISkillMutationOptions {
  /** Runs after the change is saved, e.g. to refresh agent data that embeds skills. */
  onChanged?: () => void;
}

export function useCreateSkill() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createSkill,
    onSuccess: (skill) => {
      queryClient.setQueryData(getSkillQueryOptions(skill.id).queryKey, skill);

      return queryClient.invalidateQueries({ queryKey: getSkillsQueryOptions().queryKey });
    },
  });
}

/** Saves any subset of a skill's fields, including the global `enabled` switch. */
export function useUpdateSkill({ onChanged }: ISkillMutationOptions = {}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateSkill,
    onSuccess: (skill) => {
      queryClient.setQueryData(getSkillQueryOptions(skill.id).queryKey, skill);
      queryClient.invalidateQueries({ queryKey: getSkillsQueryOptions().queryKey });
      onChanged?.();
    },
  });
}

export function useDeleteSkill({ onChanged }: ISkillMutationOptions = {}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteSkill,
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: getSkillQueryOptions(id).queryKey });
      queryClient.invalidateQueries({ queryKey: getSkillsQueryOptions().queryKey });
      onChanged?.();
    },
  });
}

/** Asks the server what an uploaded file contains. Saves nothing and touches no cache. */
export function usePreviewSkillImport() {
  return useMutation({
    mutationFn: previewSkillImport,
  });
}
