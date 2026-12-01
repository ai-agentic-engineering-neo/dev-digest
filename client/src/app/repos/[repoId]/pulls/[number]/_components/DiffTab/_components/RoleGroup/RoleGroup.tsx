/* RoleGroup — one Smart Diff group: a collapsible header (role label, one-line
   description, "● K" files with findings, "N files") and, when open, its files in a
   DiffViewer. Collapsed groups render no file cards. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { PrFile, SmartDiffRole } from "@devdigest/shared";
import { DiffViewer, type DiffCommentApi, type DiffFindingApi } from "@/components/diff-viewer";
import { ROLE_META } from "../../constants";
import { s, chevronFor } from "./styles";

export function RoleGroup({
  role,
  files,
  filesWithFindings,
  commenting,
  findings,
}: {
  role: SmartDiffRole;
  files: PrFile[];
  /** K: files of this group with ≥1 non-dismissed finding. */
  filesWithFindings: number;
  commenting?: DiffCommentApi;
  findings?: DiffFindingApi;
}) {
  const t = useTranslations("prReview");
  const meta = ROLE_META[role];
  const [open, setOpen] = React.useState(meta.defaultOpen);

  return (
    <div style={s.group}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={s.header}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <span style={s.label}>{t(meta.labelKey)}</span>
        <span style={s.description}>{t(meta.descriptionKey)}</span>
        {filesWithFindings > 0 && (
          <span role="img" style={s.findings} aria-label={t("smartDiff.filesWithFindings", { count: filesWithFindings })}>
            ● {filesWithFindings}
          </span>
        )}
        <span className="tnum" style={s.count}>
          {t("smartDiff.filesCount", { count: files.length })}
        </span>
      </button>
      {open && <DiffViewer files={files} commenting={commenting} findings={findings} />}
    </div>
  );
}
