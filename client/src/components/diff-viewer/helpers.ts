/** Pure helpers for the DiffViewer. */
import type { FindingRecord } from "@devdigest/shared";
import { HUNK_HEADER_RE, RIGHT_KEY_PREFIX } from "./constants";

/** Where a deep link points: a file, and optionally a new-side line of it. */
export type DiffFocus = { path: string; line: number | null };

export interface Line {
  kind: "add" | "del" | "ctx" | "hunk";
  text: string;
  oldNo?: number;
  newNo?: number;
}

/** Parse unified-diff patch text into renderable lines with old/new line numbers. */
export function parsePatch(patch: string | null | undefined): Line[] {
  if (!patch) return [];
  const out: Line[] = [];
  let oldNo = 0;
  let newNo = 0;
  const rows = patch.split("\n");
  // A patch ending in "\n" splits into a trailing "" that is not a line.
  if (rows[rows.length - 1] === "") rows.pop();
  for (const raw of rows) {
    // "\ No newline at end of file" is a marker, not a line of either file.
    if (raw.startsWith("\\")) continue;
    if (raw.startsWith("@@")) {
      const m = raw.match(HUNK_HEADER_RE);
      if (m) {
        oldNo = parseInt(m[1]!, 10);
        newNo = parseInt(m[2]!, 10);
      }
      out.push({ kind: "hunk", text: raw });
    } else if (raw.startsWith("+")) {
      out.push({ kind: "add", text: raw.slice(1), newNo });
      newNo++;
    } else if (raw.startsWith("-")) {
      out.push({ kind: "del", text: raw.slice(1), oldNo });
      oldNo++;
    } else {
      out.push({ kind: "ctx", text: raw.slice(raw.startsWith(" ") ? 1 : 0), oldNo, newNo });
      oldNo++;
      newNo++;
    }
  }
  return out;
}

/** `${side}:${line}` — the key a thread/line is matched on. */
export function lineKey(side: "LEFT" | "RIGHT", line: number | null | undefined): string | null {
  return line == null ? null : `${side}:${line}`;
}

/** Keys a parsed line can host a thread or finding on (RIGHT=new line, LEFT=old line). */
export function keysForLine(ln: Line): string[] {
  const keys: string[] = [];
  if (ln.kind === "add" || ln.kind === "ctx") {
    const k = lineKey("RIGHT", ln.newNo);
    if (k) keys.push(k);
  }
  if (ln.kind === "del" || ln.kind === "ctx") {
    const k = lineKey("LEFT", ln.oldNo);
    if (k) keys.push(k);
  }
  return keys;
}

/** Keys of every line in `lines`: what a thread or a finding can anchor to. */
export function renderedLineKeys(lines: Line[]): Set<string> {
  const keys = new Set<string>();
  for (const ln of lines) for (const k of keysForLine(ln)) keys.add(k);
  return keys;
}

/** Items (threads, findings) anchored to a given parsed line (RIGHT=new, LEFT=old). */
export function itemsForLine<T>(ln: Line, matched: Map<string, T[]>): T[] {
  if (matched.size === 0) return [];
  const out: T[] = [];
  for (const key of keysForLine(ln)) {
    const list = matched.get(key);
    if (list) out.push(...list);
  }
  return out;
}

/**
 * Split items into those whose key is among the rendered keys (grouped by key)
 * and the rest. An item with a null key is unplaced. Input order is kept
 * inside every bucket.
 */
export function partitionByKey<T>(
  items: T[],
  keyOf: (item: T) => string | null,
  renderedKeys: Set<string>,
): { matched: Map<string, T[]>; unplaced: T[] } {
  const matched = new Map<string, T[]>();
  const unplaced: T[] = [];
  for (const item of items) {
    const key = keyOf(item);
    if (key !== null && renderedKeys.has(key)) {
      const list = matched.get(key) ?? [];
      list.push(item);
      matched.set(key, list);
    } else {
      unplaced.push(item);
    }
  }
  return { matched, unplaced };
}

/**
 * The rendered new-side line a finding is shown on: its start line when that
 * line is rendered, else the first rendered line after it up to the end of its
 * range, else null. Bounded by the number of rendered lines, never by
 * `end_line` (a model can report a huge range).
 */
export function findingAnchorKey(
  f: Pick<FindingRecord, "start_line" | "end_line">,
  renderedKeys: Set<string>,
): string | null {
  const startKey = lineKey("RIGHT", f.start_line);
  if (startKey && renderedKeys.has(startKey)) return startKey;
  const last = Math.max(f.start_line, f.end_line ?? f.start_line);
  let best: number | null = null;
  for (const key of renderedKeys) {
    if (!key.startsWith(RIGHT_KEY_PREFIX)) continue;
    const n = Number(key.slice(RIGHT_KEY_PREFIX.length));
    if (n > f.start_line && n <= last && (best === null || n < best)) best = n;
  }
  return best === null ? null : lineKey("RIGHT", best);
}

/** The findings that belong to one file; an absent list gives none. */
export function findingsForFile<T extends Pick<FindingRecord, "file">>(
  findings: T[] | undefined,
  path: string,
): T[] {
  return findings?.filter((f) => f.file === path) ?? [];
}

/** The key of the focused line when this file renders it (new side), else null. */
export function focusLineKey(line: number | null, renderedKeys: Set<string>): string | null {
  const key = lineKey("RIGHT", line);
  return key !== null && renderedKeys.has(key) ? key : null;
}
