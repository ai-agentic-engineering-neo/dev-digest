"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import { s } from "../../styles";

export function SmartGroup({
  label,
  hint,
  color,
  filesCount,
  findingFiles,
  open,
  onToggle,
  allFiles,
  children,
}: {
  label: string;
  hint: string;
  /** CSS colour of the role square. */
  color: string;
  filesCount: number;
  findingFiles: number;
  open: boolean;
  onToggle: () => void;
  /** The button that collapses or expands every file; an empty group has none. */
  allFiles?: { anyOpen: boolean; onToggle: () => void };
  children: React.ReactNode;
}) {
  const t = useTranslations("prReview");
  const allFilesLabel = t(allFiles?.anyOpen ? "smartDiff.collapseAll" : "smartDiff.expandAll");

  return (
    <div style={s.group}>
      <div style={s.header}>
        <button type="button" aria-expanded={open} onClick={onToggle} style={s.headerToggle}>
          <Icon.ChevronRight size={13} style={s.chevron(open)} />
          <span style={s.square(color)} />
          <span style={s.label}>{label}</span>
          <span style={s.hint}>{hint}</span>
          {findingFiles > 0 && (
            <span style={s.findings} title={t("smartDiff.filesWithFindings", { count: findingFiles })}>
              <span style={s.dot} />
              {findingFiles}
            </span>
          )}
          <span style={s.count}>{t("smartDiff.filesCount", { count: filesCount })}</span>
        </button>
        {allFiles && filesCount > 0 && (
          <Button
            type="button"
            kind="ghost"
            size="sm"
            icon="ChevronsUpDown"
            aria-label={allFilesLabel}
            title={allFilesLabel}
            onClick={allFiles.onToggle}
          />
        )}
      </div>
      {open && filesCount > 0 && children}
    </div>
  );
}
