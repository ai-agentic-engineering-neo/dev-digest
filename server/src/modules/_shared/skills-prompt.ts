/**
 * Pure rendering of an agent's linked skills into prompt blocks. The review
 * run passes the result to reviewer-core as `skills`; assemblePrompt joins the
 * blocks (with a blank line) into the `## Skills / rules` user section.
 */

/** What the prompt needs from one linked skill. */
export interface PromptSkill {
  id: string;
  name: string;
  description: string;
  body: string;
  enabled: boolean;
}

export interface RenderedSkills {
  /** One markdown block per skill, in link order. */
  blocks: string[];
  /** Skill names, same order as `blocks`. */
  names: string[];
  /** Skill ids, same order as `blocks` (names can be renamed; ids can't). */
  ids: string[];
}

/** One skill → `### name` + italic directive description + body. */
export function renderSkillBlock(skill: Pick<PromptSkill, 'name' | 'description' | 'body'>): string {
  const description = skill.description.trim();
  return [`### ${skill.name.trim()}`, description ? `_${description}_` : '', skill.body.trim()]
    .filter(Boolean)
    .join('\n\n');
}

/**
 * Keep only globally enabled skills (a disabled skill leaves no trace in the
 * prompt), preserving the caller's link order.
 */
export function renderSkills(skills: PromptSkill[]): RenderedSkills {
  const enabled = skills.filter((s) => s.enabled && s.body.trim().length > 0);
  return {
    blocks: enabled.map(renderSkillBlock),
    names: enabled.map((s) => s.name),
    ids: enabled.map((s) => s.id),
  };
}
