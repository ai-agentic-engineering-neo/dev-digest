"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { s } from "../../styles";

export function SmartGroup({
  label,
  filesCount,
  findingFiles,
  defaultOpen,
  children,
}: {
  label: string;
  filesCount: number;
  findingFiles: number;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("prReview");
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <div style={s.group}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={s.header}>
        <Icon.ChevronRight size={13} style={s.chevron(open)} />
        <span style={s.label}>{label}</span>
        <span style={s.count}>{t("smartDiff.filesCount", { count: filesCount })}</span>
        {findingFiles > 0 && (
          <span style={s.findings} title={t("smartDiff.filesWithFindings", { count: findingFiles })}>
            <span style={s.dot} />
            {findingFiles}
          </span>
        )}
      </button>
      {open && filesCount > 0 && children}
    </div>
  );
}
