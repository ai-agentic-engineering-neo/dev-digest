/** "path:start-end" for a verified snippet ("path:12" for one line, the bare path without a range). */
export function evidenceLabel(path: string, start: number | null, end: number | null): string {
  if (start == null) return path;
  if (end == null || end === start) return `${path}:${start}`;
  return `${path}:${start}-${end}`;
}
