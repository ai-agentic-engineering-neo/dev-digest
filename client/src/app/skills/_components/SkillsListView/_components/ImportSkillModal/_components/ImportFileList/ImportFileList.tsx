/* ImportFileList — every entry of the upload with its status (core / reference / skipped,
   with the skip reason), plus the server's warnings. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { SkillImportFile, SkillImportFileStatus } from "@devdigest/shared";
import { formatBytes, knownReason } from "../../helpers";
import { s } from "./styles";

const STATUS_COLOR: Record<SkillImportFileStatus, string> = {
  core: "var(--ok)",
  reference: "var(--accent)",
  skipped: "var(--warn)",
};

export function ImportFileList({ files, warnings }: { files: SkillImportFile[]; warnings: string[] }) {
  const t = useTranslations("skills");
  const reasonText = (reason: string | null | undefined) => {
    const known = knownReason(reason);
    return known ? t(`import.reasons.${known}`) : (reason ?? null);
  };

  return (
    <>
      {files.length > 0 && (
        <section>
          <h3 style={s.h3}>{t("import.filesTitle")}</h3>
          <ul style={s.list} data-testid="skill-import-files">
            {files.map((f) => {
              const reason = f.status === "skipped" ? reasonText(f.reason) : null;
              return (
                <li key={f.path} style={s.row} data-status={f.status}>
                  <Badge color={STATUS_COLOR[f.status]}>{t(`import.status.${f.status}`)}</Badge>
                  <span className="mono" style={s.path(f.status === "skipped")} title={f.path}>
                    {f.path}
                  </span>
                  {reason && <span style={s.reason}>{reason}</span>}
                  <span className="mono tnum" style={s.size}>
                    {formatBytes(f.size)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {warnings.length > 0 && (
        <section>
          <h3 style={s.h3}>{t("import.warningsTitle")}</h3>
          <ul style={s.list}>
            {warnings.map((w, i) => (
              <li key={i} style={s.warning}>
                <Icon.AlertTriangle size={13} style={s.warningIcon} />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
