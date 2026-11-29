/* FileCard — one collapsible file in the diff: header (path, +/- stat, comment
   count) and, when open, its parsed lines plus any outdated comments. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { findingAnchorKey, findingsForFile, parsePatch, partitionByKey } from "../helpers";
import {
  buildThreads,
  itemsForLine,
  keysForLine,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
  cs,
} from "../comments";
import type { DiffFindingsApi } from "../findings";
import { s, chevronFor, findingDotFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";

export function FileCard({
  file,
  commenting,
  findings,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  findings?: DiffFindingsApi;
}) {
  const t = useTranslations("shell");
  const [open, setOpen] = React.useState(
    (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);

  // Keys of the lines this file renders: what a thread or a finding can anchor to.
  const renderedKeys = React.useMemo(() => {
    const keys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) keys.add(k);
    return keys;
  }, [lines]);

  // Group this file's comments into threads, then split into ones we can anchor
  // to a rendered line vs. "outdated" (GitHub dropped the line / it's not here).
  const comments = commenting?.comments;
  const { matched, outdated } = React.useMemo(() => {
    if (!comments) return { matched: new Map<string, CommentThread[]>(), outdated: [] };
    const fileThreads = buildThreads(comments.filter((c) => c.path === file.path));
    return partitionThreads(fileThreads, renderedKeys);
  }, [comments, file.path, renderedKeys]);

  // Findings of this file: anchored to a rendered line, or listed at the end.
  const allFindings = findings?.findings;
  const fileFindings = React.useMemo(
    () => findingsForFile(allFindings, file.path),
    [allFindings, file.path],
  );
  const { matched: matchedFindings, unplaced } = React.useMemo(
    () =>
      partitionByKey<FindingRecord>(fileFindings, (f) => findingAnchorKey(f, renderedKeys), renderedKeys),
    [fileFindings, renderedKeys],
  );
  const firstFinding = fileFindings[0];

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div style={s.fileCard}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={findings ? { ...s.filePath, ...s.filePathFit } : s.filePath}>
          {file.path}
        </span>
        {findings && firstFinding && (
          <span role="img" aria-label={findings.labels.fileDot} style={findingDotFor(SEV[firstFinding.severity].c)} />
        )}
        <span className="mono tnum" style={findings ? { ...s.fileStat, ...s.fileStatEnd } : s.fileStat}>
          <span style={s.addText}>+{file.additions}</span>{" "}
          <span style={s.delText}>−{file.deletions}</span>
        </span>
        {commentCount > 0 && (
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)" }}
          >
            <Icon.MessageSquare size={12} />
            {commentCount}
          </span>
        )}
      </button>
      {open && (
        <div style={s.fileBody}>
          {lines.length === 0 ? (
            <div style={s.noDiff}>{t("diffViewer.noDiffText")}</div>
          ) : (
            lines.map((ln, i) => (
              <CodeLine
                key={i}
                ln={ln}
                path={file.path}
                threads={itemsForLine(ln, matched)}
                lineFindings={itemsForLine(ln, matchedFindings)}
                commenting={commenting}
                findings={findings}
              />
            ))
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
          {findings && findings.show && unplaced.length > 0 && (
            <div style={cs.outdatedWrap}>
              <span style={cs.outdatedTitle}>{findings.labels.unplacedTitle(unplaced.length)}</span>
              {unplaced.map((f) => (
                <React.Fragment key={f.id}>{findings.renderCard(f)}</React.Fragment>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
