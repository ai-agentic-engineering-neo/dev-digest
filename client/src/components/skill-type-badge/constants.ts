import type { SkillType } from "@devdigest/shared";

/** Runtime list of `SkillType` (the shared package may only be imported as types). */
export const SKILL_TYPES = ["rubric", "convention", "security", "custom"] as const satisfies readonly SkillType[];

/** Compile-time check that `SKILL_TYPES` misses no member of the contract. */
type Missing = Exclude<SkillType, (typeof SKILL_TYPES)[number]>;
export const SKILL_TYPES_ARE_EXHAUSTIVE: [Missing] extends [never] ? true : never = true;

/** Accent colour and tinted background per skill type. */
export const SKILL_TYPE_COLORS: Record<SkillType, { color: string; bg: string }> = {
  rubric: { color: "var(--accent)", bg: "var(--accent-bg)" },
  convention: { color: "var(--ok)", bg: "var(--ok-bg)" },
  security: { color: "var(--crit)", bg: "var(--crit-bg)" },
  custom: { color: "var(--text-secondary)", bg: "color-mix(in srgb, var(--text-secondary) 12%, transparent)" },
};
