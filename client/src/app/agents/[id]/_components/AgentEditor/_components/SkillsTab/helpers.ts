import type { AgentSkill, Skill, SkillType } from "@devdigest/shared";

/** One row of the Skills tab: a workspace skill and whether this agent links it. */
export interface SkillRow {
  id: string;
  name: string;
  description: string;
  type: SkillType;
  /** Global kill switch from the Skills page. */
  enabled: boolean;
  linked: boolean;
  /** 1-based prompt position when linked. */
  position: number | null;
}

/** Move the item at `from` to index `to`. Returns a new array; out-of-range indexes return a copy. */
export function reorder<T>(list: readonly T[], from: number, to: number): T[] {
  const out = list.slice();
  if (from < 0 || from >= out.length || to < 0 || to >= out.length || from === to) return out;
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item as T);
  return out;
}

/** Move `id` to where `targetId` is now. Unknown ids leave the order unchanged. */
export function moveTo(ids: readonly string[], id: string, targetId: string): string[] {
  return reorder(ids, ids.indexOf(id), ids.indexOf(targetId));
}

/** Move `id` one step up (-1) or down (+1); clamped at the ends. */
export function moveBy(ids: readonly string[], id: string, delta: -1 | 1): string[] {
  const from = ids.indexOf(id);
  return from < 0 ? ids.slice() : reorder(ids, from, from + delta);
}

/** Attach (append at the end) or detach `id`. */
export function toggleLink(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

/** Linked skills first, in prompt order; then the unlinked ones by name. The workspace
 *  list is the fresher source for name / enabled, the link list for order. */
export function buildRows(skills: readonly Skill[], links: readonly AgentSkill[]): SkillRow[] {
  const byId = new Map(skills.map((sk) => [sk.id, sk]));
  const ordered = links.slice().sort((a, b) => a.order - b.order);
  const linkedRows: SkillRow[] = ordered.map((l, i) => {
    const sk = byId.get(l.skill_id);
    return {
      id: l.skill_id,
      name: sk?.name ?? l.name,
      description: sk?.description ?? l.description,
      type: sk?.type ?? l.type,
      enabled: sk?.enabled ?? l.enabled,
      linked: true,
      position: i + 1,
    };
  });
  const linkedIds = new Set(ordered.map((l) => l.skill_id));
  const rest: SkillRow[] = skills
    .filter((sk) => !linkedIds.has(sk.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((sk) => ({
      id: sk.id,
      name: sk.name,
      description: sk.description,
      type: sk.type,
      enabled: sk.enabled,
      linked: false,
      position: null,
    }));
  return [...linkedRows, ...rest];
}

/** Case-insensitive filter over a row's name and description. */
export function filterRows(rows: readonly SkillRow[], query: string): SkillRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows.slice();
  return rows.filter((r) => `${r.name} ${r.description}`.toLowerCase().includes(q));
}
