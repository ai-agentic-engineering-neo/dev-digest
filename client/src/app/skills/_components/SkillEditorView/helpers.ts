import type { Skill, SkillPatch } from "@devdigest/shared";
import { SKILL_BODY_MAX, SKILL_DESCRIPTION_MAX, SKILL_NAME_MAX } from "@/lib/skill-limits";
import type { SkillFormValues } from "./types";
import { DEFAULT_SKILL_TAB, MAX_DIFF_CELLS, SKILL_TABS, type SkillTab } from "./constants";

/** Blank draft for /skills/new. Manual skills start enabled. */
export const EMPTY_SKILL_FORM: SkillFormValues = {
  name: "",
  description: "",
  type: "custom",
  body: "",
  enabled: true,
};

export function formFromSkill(skill: Skill): SkillFormValues {
  return {
    name: skill.name,
    description: skill.description,
    type: skill.type,
    body: skill.body,
    enabled: skill.enabled,
  };
}

/** Validation error key (under `skills`), or null when the draft can be saved. */
export type SkillFormError = "editor.required" | "editor.tooLong";

export function validateSkillForm(form: SkillFormValues): SkillFormError | null {
  if (!form.name.trim() || !form.description.trim() || !form.body.trim()) return "editor.required";
  if (
    form.name.trim().length > SKILL_NAME_MAX ||
    form.description.trim().length > SKILL_DESCRIPTION_MAX ||
    form.body.length > SKILL_BODY_MAX
  ) {
    return "editor.tooLong";
  }
  return null;
}

/** Only the fields that differ from the saved skill (PUT sends a minimal patch). */
export function skillPatch(original: Skill, form: SkillFormValues): SkillPatch {
  const patch: SkillPatch = {};
  if (form.name.trim() !== original.name) patch.name = form.name.trim();
  if (form.description.trim() !== original.description) patch.description = form.description.trim();
  if (form.type !== original.type) patch.type = form.type;
  if (form.body !== original.body) patch.body = form.body;
  if (form.enabled !== original.enabled) patch.enabled = form.enabled;
  return patch;
}

/** True when saving the patch creates a new version (anything but `enabled`). */
export function bumpsVersion(patch: SkillPatch): boolean {
  return (["name", "description", "type", "body"] as const).some((k) => patch[k] !== undefined);
}

/** ?tab= value → a known tab (unknown / missing → Config). */
export function resolveSkillTab(raw: string | null | undefined): SkillTab {
  return SKILL_TABS.some((t) => t.key === raw) ? (raw as SkillTab) : DEFAULT_SKILL_TAB;
}

export interface DiffLine {
  kind: "same" | "add" | "del";
  text: string;
}

/**
 * Line diff of two bodies (LCS). Very large inputs degrade to "all removed,
 * all added" instead of an O(n·m) table.
 */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  if (a.length * b.length > MAX_DIFF_CELLS) {
    return [...a.map((text) => ({ kind: "del" as const, text })), ...b.map((text) => ({ kind: "add" as const, text }))];
  }
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ kind: "del", text: a[i++]! });
    } else {
      out.push({ kind: "add", text: b[j++]! });
    }
  }
  while (i < a.length) out.push({ kind: "del", text: a[i++]! });
  while (j < b.length) out.push({ kind: "add", text: b[j++]! });
  return out;
}
