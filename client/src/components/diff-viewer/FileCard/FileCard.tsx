/* FileCard — one collapsible file in the diff: header (path, +/- stat, comment
   count) and, when open, its parsed lines plus any outdated comments. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import {
  findingAnchorKey,
  focusLineKey,
  findingsForFile,
  itemsForLine,
  keysForLine,
  parsePatch,
  partitionByKey,
  renderedLineKeys,
} from "../helpers";
import {
  buildThreads,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
  cs,
} from "../comments";
import type { DiffFindingsApi } from "../findings";
import { s, chevronFor, filePathFor, fileStatFor, findingDotFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";

export function FileCard({
  file,
  commenting,
  findings,
  focused = false,
  focusLine = null,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  findings?: DiffFindingsApi;
  /** Deep link: open this file and bring `focusLine` (or the header) into view. */
  focused?: boolean;
  focusLine?: number | null;
}) {
  const t = useTranslations("shell");
  const [open, setOpen] = React.useState(
    focused || (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );
  const headerRef = React.useRef<HTMLButtonElement>(null);
  const focusRef = React.useRef<HTMLDivElement>(null);
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);

  // Keys of the lines this file renders: what a thread or a finding can anchor to.
  const renderedKeys = React.useMemo(() => renderedLineKeys(lines), [lines]);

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

  const focusKey = focused ? focusLineKey(focusLine, renderedKeys) : null;
  React.useEffect(() => {
    if (focused) setOpen(true);
  }, [focused]);
  // After opening: the marked line when it is rendered, else the file header.
  React.useEffect(() => {
    if (!focused || !open) return;
    (focusRef.current ?? headerRef.current)?.scrollIntoView?.({ block: "center" });
  }, [focused, open, focusKey]);

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div role="group" aria-label={file.path} style={s.fileCard}>
      <button ref={headerRef} type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={filePathFor(!!findings)}>
          {file.path}
        </span>
        {findings && firstFinding && (
          <span role="img" aria-label={findings.labels.fileDot} style={findingDotFor(SEV[firstFinding.severity].c)} />
        )}
        <span className="mono tnum" style={fileStatFor(!!findings)}>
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
                focused={focusKey !== null && keysForLine(ln).includes(focusKey)}
                focusRef={focusRef}
              />
            ))
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
          {findings && findings.show && unplaced.length > 0 && (
            <div style={cs.outdatedWrap}>
              <span style={cs.outdatedTitle}>{findings.labels.unplacedTitle(unplaced.length)}</span>
              {unplaced.map((f) => (
                <findings.Card key={f.id} finding={f} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
