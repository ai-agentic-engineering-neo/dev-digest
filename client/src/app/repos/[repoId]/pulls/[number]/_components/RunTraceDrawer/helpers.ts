/** Seconds-formatted duration. */
export function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** The lines containing `query` (case-insensitive); every line for an empty query. */
export function matchingLines(text: string, query: string): string[] {
  const lines = text.split("\n");
  if (!query) return lines;
  const q = query.toLowerCase();
  return lines.filter((line) => line.toLowerCase().includes(q));
}

/** A line cut into plain and matching parts, for highlighting. */
export function splitMatches(line: string, query: string): { text: string; match: boolean }[] {
  if (!query) return [{ text: line, match: false }];
  const lower = line.toLowerCase();
  const q = query.toLowerCase();
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (let at = lower.indexOf(q); at !== -1; at = lower.indexOf(q, from)) {
    if (at > from) parts.push({ text: line.slice(from, at), match: false });
    parts.push({ text: line.slice(at, at + q.length), match: true });
    from = at + q.length;
  }
  if (from < line.length) parts.push({ text: line.slice(from), match: false });
  return parts;
}
