import type { SkillSource, SkillType } from "@devdigest/shared";

/*
 * Limits restated from the contract (`SKILL_NAME_MAX`, `SKILL_DESCRIPTION_MAX`,
 * `SKILL_BODY_MAX` in `@devdigest/shared`): runtime values from that package
 * don't resolve in the Next build. `constants.test.ts` fails when they drift.
 */
export const SKILL_NAME_MAX = 100;
export const SKILL_DESCRIPTION_MAX = 500;
export const SKILL_BODY_MAX = 50_000;

/** Message keys (`skills` namespace) per skill type. A new type in the contract fails the build here. */
export const SKILL_TYPE_LABEL_KEYS: Record<SkillType, string> = {
  rubric: "listItem.type.rubric",
  convention: "listItem.type.convention",
  security: "listItem.type.security",
  custom: "listItem.type.custom",
};

/** Every skill type, in the order the type selects show them. */
export const SKILL_TYPES = Object.keys(SKILL_TYPE_LABEL_KEYS) as SkillType[];

/** Type colors from the Skills Lab design (badge text, icon tint). */
export const SKILL_TYPE_COLORS: Record<SkillType, string> = {
  rubric: "#3b82f6",
  convention: "#10b981",
  security: "#ef4444",
  custom: "#999999",
};

export const DEFAULT_SKILL_TYPE: SkillType = "custom";

/** Message keys (`skills` namespace) per skill source. */
export const SKILL_SOURCE_LABEL_KEYS: Record<SkillSource, string> = {
  manual: "listItem.source.manual",
  imported_url: "listItem.source.imported_url",
  imported_file: "listItem.source.imported_file",
  extracted: "listItem.source.extracted",
  community: "listItem.source.community",
};

/** Sources whose body someone else wrote: the UI asks for a review before enabling. */
export const UNTRUSTED_SKILL_SOURCES: readonly SkillSource[] = ["imported_url", "imported_file", "community"];

/** Largest file the import accepts, checked before anything is uploaded. */
export const SKILL_IMPORT_MAX_BYTES = 1024 * 1024;

/** File endings the import accepts (also the file input's `accept`). */
export const SKILL_IMPORT_EXTENSIONS = [".md", ".markdown", ".zip"] as const;

/** Rough characters-per-token ratio for the token estimate shown next to a body. */
export const CHARS_PER_TOKEN = 4;

/** Tabs of the skill editor, kept in `?tab=`; the first is the default. */
export const SKILL_EDITOR_TABS = ["config", "preview"] as const;
export type SkillEditorTabType = (typeof SKILL_EDITOR_TABS)[number];
