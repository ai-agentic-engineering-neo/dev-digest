import type { AgentSkillLink, Skill } from "@devdigest/shared";
import type { SkillLinkInput } from "../../../../../../../lib/hooks/skills";

export interface SkillRow {
  skill: Skill;
  linked: boolean;
  /** Enabled on this agent. */
  checked: boolean;
}

const byOrder = (links: AgentSkillLink[]) => [...links].sort((a, b) => a.order - b.order);

/** Linked skills first, in prompt order; then the rest, unchecked. */
export function toRows(skills: Skill[], links: AgentSkillLink[]): SkillRow[] {
  const byId = new Map(skills.map((s) => [s.id, s]));
  const linked = byOrder(links).flatMap((l) => {
    const skill = byId.get(l.skill_id);
    return skill ? [{ skill, linked: true, checked: l.enabled }] : [];
  });
  const linkedIds = new Set(links.map((l) => l.skill_id));
  const rest = skills
    .filter((s) => !linkedIds.has(s.id))
    .map((skill) => ({ skill, linked: false, checked: false }));
  return [...linked, ...rest];
}

export function toPayload(links: AgentSkillLink[]): SkillLinkInput[] {
  return byOrder(links).map(({ skill_id, enabled }) => ({ skill_id, enabled }));
}

/** Check / uncheck a skill. Unchecking keeps the link, so its position survives. */
export function setChecked(links: SkillLinkInput[], id: string, enabled: boolean): SkillLinkInput[] {
  if (!links.some((l) => l.skill_id === id)) return [...links, { skill_id: id, enabled }];
  return links.map((l) => (l.skill_id === id ? { ...l, enabled } : l));
}

/** Move a linked skill to index `to`; returns null when nothing would change. */
export function moveLink(links: SkillLinkInput[], id: string, to: number): SkillLinkInput[] | null {
  const from = links.findIndex((l) => l.skill_id === id);
  if (from < 0 || to < 0 || to >= links.length || to === from) return null;
  const next = [...links];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
