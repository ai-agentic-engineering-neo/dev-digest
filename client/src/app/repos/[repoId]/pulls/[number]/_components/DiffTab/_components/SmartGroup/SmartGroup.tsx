"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { s } from "../../styles";

export function SmartGroup({
  label,
  hint,
  color,
  filesCount,
  findingFiles,
  open,
  onToggle,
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
  children: React.ReactNode;
}) {
  const t = useTranslations("prReview");

  return (
    <div style={s.group}>
      <button type="button" aria-expanded={open} onClick={onToggle} style={s.header}>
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
      {open && filesCount > 0 && children}
    </div>
  );
}
