import type { AgentSkillLink } from "@devdigest/shared";

/** Move one item from `from` to `to` (immutable). Out-of-range → unchanged copy. */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** The request payload: order = array position. */
export function toLinkInputs(links: readonly AgentSkillLink[]): { skill_id: string; enabled: boolean }[] {
  return links.map((l) => ({ skill_id: l.skill_id, enabled: l.enabled }));
}

/** A link reaches the prompt only when it AND the skill itself are enabled. */
export function countEffective(links: readonly AgentSkillLink[]): number {
  return links.filter((l) => l.enabled && l.skill.enabled).length;
}

export function matchesFilter(link: AgentSkillLink, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || link.skill.name.toLowerCase().includes(q) || link.skill.type.includes(q);
}
