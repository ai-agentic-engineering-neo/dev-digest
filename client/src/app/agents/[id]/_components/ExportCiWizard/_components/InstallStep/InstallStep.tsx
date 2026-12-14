/* InstallStep — step 4: open a PR with the files, or download them as a zip. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "@devdigest/ui";
import { DOCS_URL } from "../../constants";
import type { InstallAction } from "../../helpers";

export function InstallStep({
  repo,
  count,
  action,
  error,
  onAction,
}: {
  repo: string;
  count: number;
  action: InstallAction;
  error: string | null;
  onAction: (a: InstallAction) => void;
}) {
  const t = useTranslations("ci.exportWizard");
  const card = (value: InstallAction, title: string, body: string, recommended: boolean) => (
    <label
      style={{
        display: "flex",
        gap: 12,
        padding: 14,
        borderRadius: 10,
        cursor: "pointer",
        border: `1px solid ${action === value ? "var(--accent)" : "var(--border-strong)"}`,
        background: "var(--bg-surface)",
      }}
    >
      <input type="radio" name="install-action" checked={action === value} onChange={() => onAction(value)} />
      <span style={{ display: "grid", gap: 4 }}>
        <span style={{ fontWeight: 600, display: "flex", gap: 8, alignItems: "center" }}>
          {title}
          {recommended && <Badge color="var(--ok)">{t("recommended")}</Badge>}
        </span>
        <span style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{body}</span>
      </span>
    </label>
  );
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {card("open_pr", t("installOpenPrTitle"), t("installOpenPrBody", { repo, count }), true)}
      {card("files", t("installZipTitle"), t("installZipBody"), false)}
      <a href={DOCS_URL} target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)", fontSize: 13 }}>
        {t("helpLink")}
      </a>
      {error && (
        <div role="alert" style={{ fontSize: 13, color: "var(--danger, #e5484d)" }}>
          {error}
        </div>
      )}
    </div>
  );
}
