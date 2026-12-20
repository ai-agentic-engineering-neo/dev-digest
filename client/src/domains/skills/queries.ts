import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchSkill, fetchSkills } from "./service";

export function getSkillsQueryOptions() {
  return queryOptions({
    queryKey: ["skills"],
    queryFn: () => {
      return fetchSkills();
    },
  });
}

export function getSkillQueryOptions(id: string) {
  return queryOptions({
    queryKey: ["skill", id],
    queryFn: () => {
      return fetchSkill(id);
    },
    enabled: Boolean(id),
  });
}

export function useSkills() {
  return useQuery(getSkillsQueryOptions());
}

export function useSkill(id: string) {
  return useQuery(getSkillQueryOptions(id));
}

/** Marks the skills list stale, e.g. after an agent's links change its agent counts. */
export function useInvalidateSkills() {
  const queryClient = useQueryClient();

  return () => {
    return queryClient.invalidateQueries({ queryKey: getSkillsQueryOptions().queryKey });
  };
}
