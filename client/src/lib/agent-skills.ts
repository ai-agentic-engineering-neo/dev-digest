/* Domain rules of the agent ↔ skill links. */
import type { AgentSkillLink } from "@devdigest/shared";

/** Linked skill ids in prompt order. */
export function linkedSkillIds(links: readonly AgentSkillLink[]): string[] {
  return [...links].sort((a, b) => a.order - b.order).map((l) => l.skill_id);
}
