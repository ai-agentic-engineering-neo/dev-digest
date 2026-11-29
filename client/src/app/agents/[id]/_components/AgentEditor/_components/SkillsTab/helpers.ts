import type { AgentSkillLink, Skill } from "@devdigest/shared";

/** One row of the agent Skills tab. */
export interface SkillRow {
  skill: Skill;
  linked: boolean;
  /** 0-based position in the prompt, or null when unlinked. */
  position: number | null;
}

/** Linked skill ids in prompt order (links sorted by `order`). */
export function linkedIds(links: AgentSkillLink[]): string[] {
  return [...links].sort((a, b) => a.order - b.order).map((l) => l.skill_id);
}

/**
 * Merge workspace skills with the agent's ordered link ids: linked skills first
 * in link order, then unlinked ones by name. Link ids with no matching skill
 * (deleted meanwhile) are dropped.
 */
export function buildRows(skills: Skill[], ids: string[]): SkillRow[] {
  const byId = new Map(skills.map((s) => [s.id, s]));
  const linked = ids
    .map((id) => byId.get(id))
    .filter((s): s is Skill => !!s)
    .map((skill, position) => ({ skill, linked: true, position }));
  const linkedSet = new Set(ids);
  const rest = skills
    .filter((s) => !linkedSet.has(s.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((skill) => ({ skill, linked: false, position: null }));
  return [...linked, ...rest];
}

/** Link (append at the end) or unlink a skill. */
export function toggleLink(ids: string[], skillId: string): string[] {
  return ids.includes(skillId) ? ids.filter((id) => id !== skillId) : [...ids, skillId];
}

/** Move a linked skill one slot earlier (-1) or later (+1); no-op at the edges. */
export function moveLink(ids: string[], skillId: string, delta: -1 | 1): string[] {
  const i = ids.indexOf(skillId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return ids;
  const next = [...ids];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

/** Case-insensitive filter on name + description. */
export function filterRows(rows: SkillRow[], query: string): SkillRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (r) => r.skill.name.toLowerCase().includes(q) || r.skill.description.toLowerCase().includes(q),
  );
}
