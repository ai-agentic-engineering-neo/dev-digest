/** Parse a model reply into a findings list. `null` = the reply is not a usable findings list. */

import type { FindingRange } from "../scoring/match.js";

export interface Finding extends FindingRange {
  severity?: string;
  title?: string;
  rationale?: string;
}

const FENCE = /```(?:json)?\s*\n([\s\S]*?)```/i;

function tryParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return undefined;
  }
}

/** First `[`…matching `]` in the text, string-aware. */
function bareArray(text: string): string | null {
  const start = text.indexOf("[");
  if (start === -1) return null;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === "\\") i++;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "[") depth++;
    else if (ch === "]" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

function toFindings(v: unknown): Finding[] | null {
  const list = Array.isArray(v)
    ? v
    : v && typeof v === "object" && Array.isArray((v as { findings?: unknown }).findings)
      ? (v as { findings: unknown[] }).findings
      : null;
  if (!list) return null;
  const out: Finding[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") return null;
    const o = item as Record<string, unknown>;
    if (typeof o.file !== "string" || !Number.isFinite(o.start_line) || !Number.isFinite(o.end_line)) return null;
    out.push({
      file: o.file,
      start_line: o.start_line as number,
      end_line: o.end_line as number,
      severity: typeof o.severity === "string" ? o.severity : undefined,
      title: typeof o.title === "string" ? o.title : undefined,
      rationale: typeof o.rationale === "string" ? o.rationale : undefined,
    });
  }
  return out;
}

export function parseFindings(text: string): Finding[] | null {
  const candidates: string[] = [];
  const fenced = FENCE.exec(text);
  if (fenced) candidates.push(fenced[1].trim());
  candidates.push(text.trim());
  const bare = bareArray(text);
  if (bare) candidates.push(bare);
  for (const c of candidates) {
    const parsed = tryParse(c);
    if (parsed === undefined) continue;
    const f = toFindings(parsed);
    if (f) return f;
  }
  return null;
}
