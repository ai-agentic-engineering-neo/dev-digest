/* DiffViewer — basic GitHub-style unified diff viewer. Renders real PrFile.patch
   (unified-diff text from the F1 API) as a list of collapsible FileCards.
   Optional inline comments (Files changed tab): hover a line → "+" → comment,
   posted live to GitHub; existing GitHub review comments render inline. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PrFile } from "@/lib/types";
import { type DiffCommentApi } from "../comments";
import { s } from "../styles";
import type { FileAnnotations } from "../types";
import { FileCard } from "../FileCard";

export function DiffViewer({
  files,
  commenting,
  annotationsFor,
  headerExtraFor,
}: {
  files: PrFile[];
  commenting?: DiffCommentApi;
  /** Per-file line slots (AD6); absent → plain diff. */
  annotationsFor?: (file: PrFile) => FileAnnotations | undefined;
  headerExtraFor?: (file: PrFile) => React.ReactNode;
}) {
  const t = useTranslations("shell");
  if (!files || files.length === 0) {
    return <div style={s.empty}>{t("diffViewer.noChangedFiles")}</div>;
  }
  return (
    <div style={s.list}>
      {files.map((f) => (
        <FileCard
          key={f.path}
          file={f}
          commenting={commenting}
          annotations={annotationsFor?.(f)}
          headerExtra={headerExtraFor?.(f)}
        />
      ))}
    </div>
  );
}
