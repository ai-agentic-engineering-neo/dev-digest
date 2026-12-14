import type { IconName } from "@devdigest/ui";

export type PanelTab = "config" | "context" | "preview" | "evals" | "versioning";

export interface TabDef {
  key: PanelTab;
  labelKey: string;
  icon: IconName;
}

export const TABS: TabDef[] = [
  { key: "config", labelKey: "detail.tabs.config", icon: "Settings" },
  { key: "context", labelKey: "detail.tabs.context", icon: "FileText" },
  { key: "preview", labelKey: "detail.tabs.preview", icon: "Eye" },
  { key: "evals", labelKey: "detail.tabs.evals", icon: "FlaskConical" },
  { key: "versioning", labelKey: "detail.tabs.versioning", icon: "History" },
];

export const DEFAULT_TAB: PanelTab = "config";
