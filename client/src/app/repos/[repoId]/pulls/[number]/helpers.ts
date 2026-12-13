import type { DiffFocus } from "@/components/diff-viewer";

/** DOM id of a review run's accordion root, the target of the Timeline's scroll. */
export function reviewRunDomId(runId: string): string {
  return `review-run-${runId}`;
}

/** `current` query string with `tab=diff`, `file` and `line` set (`line` removed when null). */
export function diffDeepLinkQuery(current: string, file: string, line: number | null): string {
  const sp = new URLSearchParams(current);
  sp.set("tab", "diff");
  sp.set("file", file);
  if (line === null) sp.delete("line");
  else sp.set("line", String(line));
  return sp.toString();
}

/**
 * The deep link of the URL: a `file`, and a `line` when it is a positive integer.
 * A bad `line` is dropped and the file still opens (client AC-17: the file header is the fallback).
 */
export function readDiffFocus(params: URLSearchParams): DiffFocus | null {
  const path = params.get("file");
  if (!path) return null;
  const raw = params.get("line");
  const line = raw !== null && /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null;
  return { path, line };
}
