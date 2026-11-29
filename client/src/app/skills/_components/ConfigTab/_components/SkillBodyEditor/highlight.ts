/* A light markdown highlighter for the skill body editor: headings, list markers and **bold**.
   Segments of a line always concatenate back to the line — the highlight layer sits exactly under
   the textarea, so it may recolour characters but never add or drop one. */

export type SegmentKind = "text" | "heading" | "marker" | "bold" | "code";

export interface Segment {
  text: string;
  kind: SegmentKind;
}

const FENCE_RE = /^\s*(```|~~~)/;
const HEADING_RE = /^\s{0,3}#{1,6}(\s|$)/;
const LIST_RE = /^(\s*(?:[-*+]|\d{1,9}[.)])(?=\s))(.*)$/;
const BOLD_RE = /(\*\*[^*]+\*\*)/;

function inline(text: string): Segment[] {
  // With a capturing group, split() puts the matches at the odd indexes.
  return text
    .split(BOLD_RE)
    .map((part, i): Segment => ({ text: part, kind: i % 2 === 1 ? "bold" : "text" }))
    .filter((seg) => seg.text.length > 0);
}

export function highlightMarkdown(source: string): Segment[][] {
  let inFence = false;
  // Same line breaks as a textarea, which turns CRLF / CR into LF.
  return source.split(/\r\n?|\n/).map((line): Segment[] => {
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      return [{ text: line, kind: "code" }];
    }
    if (inFence) return line ? [{ text: line, kind: "code" }] : [];
    if (HEADING_RE.test(line)) return [{ text: line, kind: "heading" }];
    const list = LIST_RE.exec(line);
    if (list) return [{ text: list[1] ?? "", kind: "marker" }, ...inline(list[2] ?? "")];
    return inline(line);
  });
}
