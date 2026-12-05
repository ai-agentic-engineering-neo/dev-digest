import type { IconName } from "@devdigest/ui";
import type { SkillType } from "@devdigest/shared";

/** Tabs rendered in the right pane of /skills. Order matches the design. */
export interface SkillEditorTab {
  key: string;
  label: string;
  icon: IconName;
}

export const TABS: readonly SkillEditorTab[] = [
  { key: "config", label: "Config", icon: "Settings" },
  { key: "preview", label: "Preview", icon: "Eye" },
  { key: "evals", label: "Evals", icon: "FlaskConical" },
  { key: "stats", label: "Stats", icon: "BarChart" },
  { key: "versions", label: "Versions", icon: "History" },
];

export const VALID_TABS = new Set(TABS.map((t) => t.key));

export const TYPE_OPTIONS: { value: SkillType; label: string }[] = [
  { value: "rubric", label: "rubric" },
  { value: "convention", label: "convention" },
  { value: "security", label: "security" },
  { value: "custom", label: "custom" },
];
