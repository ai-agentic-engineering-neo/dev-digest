import type { SkillListItem } from "@devdigest/shared";

/** Linked skills in prompt order, then the others in list order. Unknown linked ids are skipped. */
export function orderSkills(skills: SkillListItem[], linkedIds: string[]) {
  const byId = new Map(skills.map((sk) => [sk.id, sk]));
  const linked = linkedIds.flatMap((id) => byId.get(id) ?? []);
  const linkedSet = new Set(linkedIds);
  return { linked, others: skills.filter((sk) => !linkedSet.has(sk.id)) };
}

/** Attach (at the end) or detach a skill. */
export function setLinked(ids: string[], id: string, linked: boolean): string[] {
  if (!linked) return ids.filter((x) => x !== id);
  return ids.includes(id) ? ids : [...ids, id];
}

/**
 * Move `id` one step up or down among the visible ids (a filtered list skips hidden neighbours).
 * Returns `ids` unchanged at either end.
 */
export function stepBy(
  ids: string[],
  id: string,
  delta: -1 | 1,
  isVisible: (id: string) => boolean,
): string[] {
  const visible = ids.filter(isVisible);
  const index = visible.indexOf(id);
  const target = index === -1 ? undefined : visible[index + delta];
  return target === undefined ? ids : moveTo(ids, id, target);
}

/** Move `id` to the position `targetId` holds now. */
export function moveTo(ids: string[], id: string, targetId: string): string[] {
  const from = ids.indexOf(id);
  const to = ids.indexOf(targetId);
  if (from === -1 || to === -1 || from === to) return ids;
  const next = ids.filter((x) => x !== id);
  next.splice(to, 0, id);
  return next;
}
