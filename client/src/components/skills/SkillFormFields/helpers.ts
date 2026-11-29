import type { Skill, SkillType } from "@devdigest/shared";
import { SKILL_BODY_MAX, SKILL_DESCRIPTION_MAX, SKILL_NAME_MAX } from "./constants";

/** The editable part of a skill, shared by the editor and the import preview. */
export interface SkillDraft {
  name: string;
  description: string;
  type: SkillType;
  body: string;
}

export type DraftField = keyof SkillDraft;

/** A field problem: `required` (blank after trim) or `tooLong` (over the contract max). */
export type DraftError = { kind: "required" } | { kind: "tooLong"; count: number; max: number };

export const EMPTY_DRAFT: SkillDraft = { name: "", description: "", type: "rubric", body: "" };

const MAX: Record<Exclude<DraftField, "type">, number> = {
  name: SKILL_NAME_MAX,
  description: SKILL_DESCRIPTION_MAX,
  body: SKILL_BODY_MAX,
};

export function toDraft(skill: Pick<Skill, DraftField>): SkillDraft {
  return { name: skill.name, description: skill.description, type: skill.type, body: skill.body };
}

/** Field errors as the server would reject them (trimmed, required, max length). */
export function draftErrors(d: SkillDraft): Partial<Record<DraftField, DraftError>> {
  const out: Partial<Record<DraftField, DraftError>> = {};
  for (const field of Object.keys(MAX) as (keyof typeof MAX)[]) {
    const value = d[field].trim();
    if (!value) out[field] = { kind: "required" };
    else if (value.length > MAX[field]) out[field] = { kind: "tooLong", count: value.length, max: MAX[field] };
  }
  return out;
}

export function isDraftValid(d: SkillDraft): boolean {
  return Object.keys(draftErrors(d)).length === 0;
}

/** Trimmed copy for sending to the API. */
export function cleanDraft(d: SkillDraft): SkillDraft {
  return { name: d.name.trim(), description: d.description.trim(), type: d.type, body: d.body.trim() };
}
