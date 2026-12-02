"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { SmartDiffRole } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import type { DiffCommentApi, FileAnnotations } from "@/components/diff-viewer";
import { FileCard } from "@/components/diff-viewer/FileCard";
import { AUTO_EXPAND_MAX_LINES } from "@/components/diff-viewer/constants";
import { ROLE_COLOR } from "../../constants";
import { s } from "./styles";

const isAutoOpen = (f: PrFile) => (f.additions ?? 0) + (f.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES;

export function DiffGroup({
  role,
  files,
  openFindingFiles,
  open,
  onToggle,
  fileOpen,
  onFileOpenChange,
  onSetAllFiles,
  commenting,
  annotationsFor,
  headerExtraFor,
}: {
  role: SmartDiffRole;
  files: PrFile[];
  /** Distinct files of this group with ≥1 open finding. */
  openFindingFiles: number;
  open: boolean;
  onToggle: (role: SmartDiffRole) => void;
  /** Explicit open override per path (⇕ / manual); absent → FileCard's auto-expand. */
  fileOpen: Readonly<Record<string, boolean>>;
  onFileOpenChange: (path: string, open: boolean) => void;
  onSetAllFiles: (paths: string[], open: boolean) => void;
  commenting?: DiffCommentApi;
  annotationsFor: (file: PrFile) => FileAnnotations | undefined;
  headerExtraFor: (file: PrFile) => React.ReactNode;
}) {
  const t = useTranslations("prReview.smartDiff");
  const label = t(`${role}Label`);
  const empty = files.length === 0;
  const allOpen = files.every((f) => fileOpen[f.path] ?? isAutoOpen(f));
  const color = ROLE_COLOR[role];

  return (
    <section style={s.group(empty)} aria-label={label}>
      <div style={s.row}>
        <button
          type="button"
          disabled={empty}
          aria-expanded={!empty && open}
          aria-label={t("toggleGroup", { group: label })}
          onClick={() => onToggle(role)}
          style={s.main}
        >
          {open && !empty ? <Icon.ChevronDown size={14} /> : <Icon.ChevronRight size={14} />}
          <span aria-hidden style={s.square(color)} />
          <span style={s.label}>{label}</span>
          <span style={s.desc}>{t(`${role}Description`)}</span>
        </button>
        {openFindingFiles > 0 && (
          <span style={s.findings} title={t("openFindingsCount", { count: openFindingFiles })}>
            <span aria-hidden style={s.dot} />
            <span aria-label={t("openFindingsCount", { count: openFindingFiles })}>{openFindingFiles}</span>
          </span>
        )}
        <span style={s.count}>{t("filesCount", { count: files.length })}</span>
        {!empty && (
          <button
            type="button"
            aria-label={t(allOpen ? "collapseAll" : "expandAll", { group: label })}
            onClick={() =>
              onSetAllFiles(
                files.map((f) => f.path),
                !allOpen,
              )
            }
            style={s.expandAll}
          >
            <Icon.ChevronsUpDown size={14} />
          </button>
        )}
      </div>
      {open && !empty && (
        <div style={s.body}>
          {files.map((f) => (
            <FileCard
              key={f.path}
              file={f}
              commenting={commenting}
              open={fileOpen[f.path]}
              onOpenChange={(next) => onFileOpenChange(f.path, next)}
              annotations={annotationsFor(f)}
              headerExtra={headerExtraFor(f)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
