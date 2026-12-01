// INSIGHTS.md → the entries a reviewer bucket must apply, inlined into its prompt.
//
// Entries are kept unless they are clearly about the agent tooling: every path-like ref in the entry's
// "(date, refs)" tail points into `.claude/agents/`, and the bucket itself changes nothing under `.claude/`.
// Anything else is kept, including entries with no refs, branch names or commit hashes: when in doubt the
// reviewer still gets the check. A `#` heading ends the current entry, so later sections are never absorbed.

const ENTRY_START = /^- \*\*/;
const TAIL = /\((\d{4}-\d{2}-\d{2})([^()]*)\)\s*$/;

/**
 * Split an INSIGHTS.md into its entries (top-level `- **…**` bullets with their indented dated comments).
 * The intro before the first entry is dropped.
 * @returns {{ text: string, refs: string[] }[]}
 */
export function parseInsights(md) {
  const entries = [];
  let cur = null;
  for (const line of String(md ?? '').split('\n')) {
    if (ENTRY_START.test(line)) {
      if (cur) entries.push(cur);
      cur = { lines: [line] };
    } else if (/^#/.test(line)) {
      // a heading ends the entry: headings and prose after it are not part of any entry
      if (cur) entries.push(cur);
      cur = null;
    } else if (cur && line.trim() !== '' && /^\s/.test(line)) {
      cur.lines.push(line);
    } else if (cur && line.trim() !== '') {
      // a wrapped first line that does not start with spaces (older entries)
      cur.lines.push(line);
    }
  }
  if (cur) entries.push(cur);
  return entries.map(({ lines }) => {
    // The "(date, refs)" tail of the entry itself; dated sub-bullets (`  - 2026-… confirmed: …`) are comments.
    const tailLine = [...lines].reverse().find((l) => !/^\s+- \d{4}-/.test(l) && TAIL.test(l)) ?? '';
    const m = tailLine.match(TAIL);
    const refs = m
      ? m[2]
          .split(',')
          .map((r) => r.trim().replace(/`/g, '').split(/\s+/)[0])
          .filter(Boolean)
      : [];
    return { text: lines.join('\n'), refs };
  });
}

/** A ref that names a path (has a slash), as opposed to a commit hash, version or plain word. */
function isPathRef(ref) {
  return ref.includes('/');
}

/** True when the entry is only about the agent tooling (`.claude/agents/**`). */
export function isAgentToolingOnly(entry) {
  const pathRefs = entry.refs.filter(isPathRef);
  return pathRefs.length > 0 && pathRefs.every((r) => r.startsWith('.claude/agents/'));
}

/**
 * Entries of one INSIGHTS file that apply to a bucket of `bucketPaths`.
 * @returns {{ kept: string[], dropped: number }}
 */
export function insightsForBucket(md, bucketPaths) {
  const touchesClaude = bucketPaths.some((p) => p.startsWith('.claude/'));
  const entries = parseInsights(md);
  const kept = entries.filter((e) => touchesClaude || !isAgentToolingOnly(e)).map((e) => e.text);
  return { kept, dropped: entries.length - kept.length };
}
