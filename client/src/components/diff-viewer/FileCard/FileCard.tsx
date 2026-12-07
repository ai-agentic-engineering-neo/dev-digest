/* FileCard — one collapsible file in the diff: header (path, +/- stat, comment
   count) and, when open, its parsed lines plus any outdated comments. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { PrFile } from "@/lib/types";
import type { FindingRecord } from "@devdigest/shared";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { parsePatch, type Line } from "../helpers";
import {
  buildThreads,
  keysForLine,
  partitionThreads,
  type CommentThread,
  type DiffCommentApi,
} from "../comments";
import { s, chevronFor } from "../styles";
import { CodeLine } from "../CodeLine";
import { OutdatedComments } from "../OutdatedComments";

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
  findingDot,
  findingCount,
  findingColor = "var(--accent)",
  findingsByLine,
  forceCollapsed,
  collapseKey,
  prId,
}: {
  file: PrFile;
  commenting?: DiffCommentApi;
  /** When true, renders a findings badge next to the file stats. */
  findingDot?: boolean;
  /** Total number of findings in this file — shown in the badge when findingDot is true. */
  findingCount?: number;
  /** CSS color for the findings dot — reflects highest severity. */
  findingColor?: string;
  /** Finding records keyed by "RIGHT:<lineNo>" — passed down to each CodeLine. */
  findingsByLine?: Map<string, FindingRecord[]>;
  /** When true, initialises the card as collapsed regardless of line count. */
  forceCollapsed?: boolean;
  /** Increment this value to collapse the card from the outside. */
  collapseKey?: number;
  /** PR id for cache invalidation after accept/dismiss actions on inline findings. */
  prId?: string;
}) {
  const t = useTranslations("shell");
  const [open, setOpen] = React.useState(
    forceCollapsed ? false : (file.additions ?? 0) + (file.deletions ?? 0) <= AUTO_EXPAND_MAX_LINES
  );

  React.useEffect(() => {
    if (collapseKey) setOpen(false);
  }, [collapseKey]);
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

  const commentCount = commenting
    ? commenting.comments.filter((c) => c.path === file.path).length
    : 0;

  return (
    <div style={s.fileCard}>
      <div onClick={() => setOpen((o) => !o)} style={s.fileHeader}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <Icon.FileText size={14} style={s.fileIcon} />
        <span className="mono" style={s.filePath}>
          {file.path}
        </span>
        {findingDot && !!findingCount && (
          <span
            aria-label="This file has findings"
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: findingColor }}
          >
            <span
              style={{ width: 6, height: 6, borderRadius: "50%", background: findingColor, flexShrink: 0, display: "inline-block" }}
            />
            {findingCount}
          </span>
        )}
        <span className="mono tnum" style={s.fileStat}>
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
                findingsByLine={findingsByLine}
                prId={prId}
              />
            ))
          )}
          {commenting && commenting.showComments && <OutdatedComments threads={outdated} />}
        </div>
      )}
    </div>
  );
}
