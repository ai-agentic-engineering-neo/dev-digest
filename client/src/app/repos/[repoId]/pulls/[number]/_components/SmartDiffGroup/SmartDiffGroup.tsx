/* SmartDiffGroup — one collapsible role group of the Files changed tab: label,
   the number of files with findings, the file count, and (when open) the
   files. It gets numbers, not rules; DiffTab decides what is open. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFindingsApi, type DiffFocus } from "@/components/diff-viewer";
import type { PrFile, Severity, SmartDiffRole } from "@devdigest/shared";
import { ROLE_LABEL_KEY } from "./constants";
import { s } from "./styles";

export interface SmartDiffGroupProps {
  role: SmartDiffRole;
  files: PrFile[];
  /** Files of this group with at least one finding. */
  findingFiles: number;
  /** Severity of the group's first finding, or null without findings. */
  topSeverity: Severity | null;
  open: boolean;
  onToggle: (open: boolean) => void;
  viewer: { commenting: DiffCommentApi; findings: DiffFindingsApi; focus?: DiffFocus | null };
}

export function SmartDiffGroup({ role, files, findingFiles, topSeverity, open, onToggle, viewer }: SmartDiffGroupProps) {
  const t = useTranslations("prReview");
  const empty = files.length === 0;
  const label = t(`smartDiff.${ROLE_LABEL_KEY[role]}`);
  return (
    <div style={s.card}>
      <button
        type="button"
        aria-expanded={open && !empty}
        disabled={empty}
        title={t("smartDiff.groupToggle", { role: label })}
        onClick={() => onToggle(!open)}
        style={s.header(empty)}
      >
        <Icon.ChevronRight size={13} style={s.chevron(open && !empty)} />
        <span style={s.label}>{label}</span>
        {findingFiles > 0 && topSeverity && (
          <span
            role="img"
            aria-label={t("smartDiff.filesWithFindings", { count: findingFiles })}
            style={s.findingDot(SEV[topSeverity].c)}
          >
            {findingFiles}
          </span>
        )}
        <span style={s.count}>{t("smartDiff.filesCount", { count: files.length })}</span>
      </button>
      {open && !empty && (
        <div style={s.body}>
          <DiffViewer files={files} commenting={viewer.commenting} findings={viewer.findings} focus={viewer.focus} />
        </div>
      )}
    </div>
  );
}

export default SmartDiffGroup;
