/**
 * Skill presentation helpers shared by the Skills page, the agent editor's
 * Skills tab and the run trace. Domain-free: plain values + pure functions.
 *
 * Values mirror the `SkillType` / `SkillSource` enums in @devdigest/shared —
 * mirrored (not imported at runtime) because the shared package may only be
 * imported with `import type` on the client (see client/INSIGHTS.md).
 */
import type { SkillSource, SkillType } from "@devdigest/shared";

export const SKILL_TYPES: readonly SkillType[] = ["rubric", "convention", "security", "custom"];

/** Mirrors SKILL_NAME_PATTERN in the shared contracts (kebab-case, 2–64 chars). */
export const SKILL_NAME_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
export const SKILL_DESCRIPTION_MAX = 300;
export const SKILL_BODY_MAX = 20_000;

/** Accent colour per skill type (rubric blue, convention green, security red, custom grey). */
export const SKILL_TYPE_COLOR: Record<SkillType, string> = {
  rubric: "var(--accent)",
  convention: "var(--ok)",
  security: "var(--crit)",
  custom: "var(--text-secondary)",
};

/** Where a skill came from, collapsed to the four labels the UI shows. */
export type SkillOrigin = "manual" | "extracted" | "community" | "imported";

export function skillOrigin(source: SkillSource): SkillOrigin {
  if (source === "imported_file" || source === "imported_url") return "imported";
  return source;
}

/** An imported skill that was never enabled still needs a human read-through. */
export function needsVetting(skill: { source: SkillSource; enabled: boolean }): boolean {
  return skillOrigin(skill.source) === "imported" && !skill.enabled;
}

/** Rough token estimate (~4 chars/token) for live feedback in the editor. */
export function approxTokens(text: string): number {
  return text.length === 0 ? 0 : Math.ceil(text.length / 4);
}

/**
 * The exact block the reviewing model receives for one skill. Mirrors
 * `renderSkillBlock` in reviewer-core/src/prompt.ts — keep them in sync.
 */
export function renderSkillBlock(skill: { name: string; description?: string | null; body: string }): string {
  const head = `### Skill: ${skill.name}`;
  const desc = skill.description?.trim();
  const body = skill.body.trim();
  return desc ? `${head}\n> ${desc}\n\n${body}` : `${head}\n\n${body}`;
}

/** Turn free text into a valid skill name (used to prefill from a filename). */
export function toSkillName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\.(md|zip)$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/** The editable fields of a skill (create form, config tab, Conventions modal). */
export interface SkillFormState {
  name: string;
  description: string;
  type: SkillType;
  body: string;
  enabled: boolean;
}

export type FormProblem = "nameInvalid" | "required";

/** Client-side mirror of CreateSkillInput's rules; the server re-validates. */
export function validateForm(form: SkillFormState): FormProblem | null {
  if (!form.name || !form.description.trim() || !form.body.trim()) return "required";
  if (!SKILL_NAME_RE.test(form.name)) return "nameInvalid";
  if (form.description.length > SKILL_DESCRIPTION_MAX || form.body.length > SKILL_BODY_MAX) return "required";
  return null;
}
