"use client";

import React from "react";
import { useAgentSkills, useSetAgentSkills, useSkills } from "@/lib/hooks/skills";
import { buildRows, moveBy, moveTo, toggleLink } from "./helpers";

/** Data and actions for the Skills tab. Every change sends the full ordered set at once
 *  (optimistic in the hook, rolled back on error). */
export function useSkillLinks(agentId: string) {
  const skills = useSkills();
  const links = useAgentSkills(agentId);
  const setLinks = useSetAgentSkills(agentId);

  const rows = React.useMemo(() => buildRows(skills.data ?? [], links.data ?? []), [skills.data, links.data]);
  const linkedIds = React.useMemo(() => rows.filter((r) => r.linked).map((r) => r.id), [rows]);

  const save = (next: string[]) => {
    if (next.join() !== linkedIds.join()) setLinks.mutate(next);
  };

  return {
    rows,
    linkedCount: linkedIds.length,
    total: skills.data?.length ?? 0,
    isLoading: skills.isLoading || links.isLoading,
    isError: skills.isError || links.isError,
    refetch: () => {
      void skills.refetch();
      void links.refetch();
    },
    saving: setLinks.isPending,
    toggle: (id: string) => save(toggleLink(linkedIds, id)),
    moveBy: (id: string, delta: -1 | 1) => save(moveBy(linkedIds, id, delta)),
    moveTo: (id: string, targetId: string) => save(moveTo(linkedIds, id, targetId)),
  };
}
