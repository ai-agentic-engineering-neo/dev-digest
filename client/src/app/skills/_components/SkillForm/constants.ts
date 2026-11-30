import type { SkillType } from "@devdigest/shared";

export const SKILL_TYPES: readonly SkillType[] = ["rubric", "convention", "security", "custom"];

/** Field limits — mirror the server's zod schema (modules/skills/routes.ts). */
export const LIMITS = { name: 100, description: 1000, body: 50_000 } as const;
