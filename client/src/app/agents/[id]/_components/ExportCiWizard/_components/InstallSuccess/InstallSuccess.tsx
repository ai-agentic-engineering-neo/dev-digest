/* InstallSuccess — result view with the PR link and the post-install checklist. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { DOCS_URL, SECRET_NAME, STATUS_CHECKS_URL, STATUS_CHECK_NAME } from "../../constants";

const link = { color: "var(--accent)" } as const;

export function InstallSuccess({ repo, prUrl }: { repo: string; prUrl: string | null }) {
  const t = useTranslations("ci.exportWizard.success");
  return (
    <div style={{ display: "grid", gap: 14, fontSize: 14 }}>
      <div style={{ fontWeight: 700, fontSize: 15 }}>{t("title")}</div>
      {prUrl ? (
        <div>
          {t("prOpened", { repo })}{" "}
          <a href={prUrl} target="_blank" rel="noopener noreferrer" style={link}>
            {t("viewPr")}
          </a>
        </div>
      ) : (
        <div>{t("zipDownloaded", { repo })}</div>
      )}
      <div style={{ fontWeight: 600 }}>{t("checklist")}</div>
      <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6, color: "var(--text-secondary)" }}>
        <li>{t("stepSecret", { secret: SECRET_NAME })}</li>
        <li>{t("stepCheck", { check: STATUS_CHECK_NAME })}</li>
        <li>{t("stepForks")}</li>
        <li>{t("stepActionsRead")}</li>
        <li>{t("stepPrCheck", { secret: SECRET_NAME })}</li>
      </ul>
      <div style={{ display: "flex", gap: 16, fontSize: 13 }}>
        <a href={DOCS_URL} target="_blank" rel="noopener noreferrer" style={link}>
          {t("secretsDocs")}
        </a>
        <a href={STATUS_CHECKS_URL} target="_blank" rel="noopener noreferrer" style={link}>
          {t("statusChecksDocs")}
        </a>
      </div>
    </div>
  );
}
