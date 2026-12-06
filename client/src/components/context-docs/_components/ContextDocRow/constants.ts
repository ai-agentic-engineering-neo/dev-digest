import type { ContextDocType } from "@devdigest/shared";

/** Badge colours and the message key (under `context.type`) of each document type. */
export const TYPE_BADGE: Record<
  ContextDocType,
  { color: string; bg: string; labelKey: string }
> = {
  spec: {
    color: "var(--accent-text)",
    bg: "var(--accent-bg)",
    labelKey: "spec",
  },
  doc: {
    color: "var(--text-secondary)",
    bg: "var(--bg-hover)",
    labelKey: "doc",
  },
  insight: { color: "var(--warn)", bg: "var(--warn-bg)", labelKey: "insight" },
};
