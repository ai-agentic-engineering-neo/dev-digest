/* FileCard — one collapsible file in the diff: header (path, finding counters,
   +/- stat, comment count) and, when open, its parsed lines plus any outdated
   comments. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { PrFile } from "@/lib/types";
import { parsePatch, type Line } from "../helpers";
import {
  buildThreads,
  cs,
  keysForLine,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
} from "../comments";
import { findingsForLine, findingsOutsidePatch, type DiffFindingsApi } from "../findings";
import { opensByDefault } from "../open-state";
import { s, chevronFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";
import { SeverityCounts } from "../SeverityCounts";

/** Threads anchored to a given parsed line (RIGHT=new, LEFT=old). */
function threadsForLine(ln: Line, matched: Map<string, CommentThread[]>): CommentThread[] {
  if (matched.size === 0) return [];
  const out: CommentThread[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

export function FileCard({
  file,
  commenting,
  findings,
  open: controlledOpen,
  onToggle,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  findings?: DiffFindingsApi;
  /** Pass `open` together with `onToggle` to control the card from outside. */
  open?: boolean;
  onToggle?: () => void;
}) {
  const t = useTranslations("shell");
  const [ownOpen, setOwnOpen] = React.useState(() => opensByDefault(file));
  const open = controlledOpen ?? ownOpen;
  const toggle = onToggle ?? (() => setOwnOpen((o) => !o));
  const lines = React.useMemo(() => parsePatch(file.patch), [file.patch]);

  // Group this file's comments into threads, then split into ones we can anchor
  // to a rendered line vs. "outdated" (GitHub dropped the line / it's not here).
  const comments = commenting?.comments;
  const { matched, outdated } = React.useMemo(() => {
    if (!comments) return { matched: new Map<string, CommentThread[]>(), outdated: [] };
    const fileThreads = buildThreads(comments.filter((c) => c.path === file.path));
    const renderedKeys = new Set<string>();
    for (const ln of lines) for (const k of keysForLine(ln)) renderedKeys.add(k);
    return partitionThreads(fileThreads, renderedKeys);
  }, [comments, file.path, lines]);

  const fileFindings = (findings?.items ?? []).filter((x) => x.file === file.path);
  const hasFindings = fileFindings.some((x) => !x.dismissed_at);
  const outside = findingsOutsidePatch(lines, fileFindings);

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div style={s.fileCard}>
      <div onClick={toggle} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.filePath}>
          {file.path}
        </span>
        {hasFindings && (
          <span
            role="img"
            aria-label={t("diffViewer.hasFindings")}
            title={t("diffViewer.hasFindings")}
            style={s.findingDot}
          />
        )}
        <span style={s.fileMeta}>
          <SeverityCounts findings={fileFindings} />
          <span className="mono tnum" style={s.fileStat}>
            <span style={s.addText}>+{file.additions}</span>{" "}
            <span style={s.delText}>−{file.deletions}</span>
          </span>
        </span>
        {commentCount > 0 && (
          <span
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-muted)" }}
          >
            <Icon.MessageSquare size={12} />
            {commentCount}
          </span>
        )}
      </div>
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
                threads={threadsForLine(ln, matched)}
                commenting={commenting}
                findings={findings}
                lineFindings={findingsForLine(ln, fileFindings)}
              />
            ))
          )}
          {findings?.showCards && outside.length > 0 && (
            <div style={cs.outdatedWrap}>
              <span style={cs.outdatedTitle}>{t("diffViewer.findingsOutsideDiff")}</span>
              {outside.map((x) => (
                <React.Fragment key={x.id}>{findings.renderCard(x)}</React.Fragment>
              ))}
            </div>
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
        </div>
      )}
    </div>
  );
}
