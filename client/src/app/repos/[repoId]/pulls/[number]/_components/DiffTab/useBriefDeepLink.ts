/* Brief deep link into the Files tab: `?tab=diff&file=&line=&sha=` (all untrusted, see parseBriefDeepLink). */
"use client";

import React from "react";
import { useSearchParams } from "next/navigation";
import type { SmartDiffRole } from "@devdigest/shared";
import type { DiffOrder } from "./_components/OrderToggle";
import { BRIEF_HIGHLIGHT_MS } from "./constants";
import { parseBriefDeepLink } from "./helpers";
import type { DiffUiState } from "./useDiffUiState";

export interface UseBriefDeepLinkInput {
  /** PR files; `role` is the Smart-order group of the file (absent in Original order). */
  files: ReadonlyArray<{ path: string; role?: SmartDiffRole }>;
  headSha: string | null;
  /** The loaded `smartDiff.head_sha ?? null`. */
  diffSha: string | null;
  /** Smart diff settled (data or error). */
  diffLoaded: boolean;
  ui: Pick<DiffUiState, "openGroup" | "setFilesOpen" | "fileOpen" | "openGroups">;
  /** The order actually rendered. */
  order: DiffOrder;
}

export interface BriefDeepLinkResult {
  notice: "lineStale" | "lineNotShown" | "fileNotInDiff" | null;
  noticeLine: number | null;
  currentLine: { path: string; line: number } | null;
  fromBrief: boolean;
}

/** Header cards are located by attribute value, never by an interpolated selector. */
function findByAttr(root: ParentNode, selector: string, attr: string, value: string): Element | null {
  for (const el of Array.from(root.querySelectorAll(selector))) {
    if (el.getAttribute(attr) === value) return el;
  }
  return null;
}

export function useBriefDeepLink({
  files,
  headSha,
  diffSha,
  diffLoaded,
  ui,
  order,
}: UseBriefDeepLinkInput): BriefDeepLinkResult {
  const search = useSearchParams();
  const key = search?.toString() ?? ""; // null outside a mounted app router (isolated tests)
  const fromBrief = !!search?.get("file");

  const target = React.useMemo(
    () => parseBriefDeepLink(new URLSearchParams(key), new Set(files.map((f) => f.path)), headSha, diffSha),
    [key, files, headSha, diffSha],
  );
  const role = files.find((f) => f.path === target.file)?.role;
  const file = target.file;
  const line = target.lineHonoured ? target.line : null;
  const { openGroup, setFilesOpen } = ui;
  const isFileOpen = file !== null && ui.fileOpen[file] === true;
  const isGroupOpen = order !== "smart" || role === undefined || ui.openGroups.has(role);

  const [currentLine, setCurrentLine] = React.useState<{ path: string; line: number } | null>(null);
  const [notShown, setNotShown] = React.useState<{ key: string; line: number } | null>(null);
  const openedKey = React.useRef<string | null>(null);
  const settledKey = React.useRef<string | null>(null);

  // 1. Open the group (Smart order) and the file, once per link.
  React.useEffect(() => {
    if (!diffLoaded || file === null || openedKey.current === key) return;
    openedKey.current = key;
    if (order === "smart" && role) openGroup(role);
    setFilesOpen([file], true);
  }, [diffLoaded, file, key, order, role, openGroup, setFilesOpen]);

  // 2. After render: scroll, mark the line, focus the header.
  React.useEffect(() => {
    if (!diffLoaded || file === null || !isFileOpen || !isGroupOpen || settledKey.current === key) return;
    const header = findByAttr(document, "[data-file-path]", "data-file-path", file);
    if (!header) return;
    settledKey.current = key;
    const row =
      line === null ? null : findByAttr(header.parentElement ?? document, "[data-new-line]", "data-new-line", String(line));
    (row ?? header).scrollIntoView?.({ block: "center" });
    if (line !== null && row) {
      setCurrentLine({ path: file, line });
      setTimeout(() => setCurrentLine(null), BRIEF_HIGHLIGHT_MS);
    } else if (line !== null) {
      setNotShown({ key, line });
    }
    (header as HTMLElement).focus({ preventScroll: true });
  }, [diffLoaded, file, line, key, isFileOpen, isGroupOpen]);

  const lineNotShown = notShown?.key === key ? notShown.line : null;
  const notice = diffLoaded ? (lineNotShown !== null ? "lineNotShown" : target.notice) : null;
  return {
    notice,
    noticeLine: lineNotShown ?? (notice === "lineStale" ? target.line : null),
    currentLine,
    fromBrief,
  };
}
