import { IntentRiskKind, type IntentClassification } from '@devdigest/shared';

const MAX_INTENT_CHARS = 300;
const MAX_SCOPE_ITEMS = 8;
const MAX_SCOPE_CHARS = 120;
const MAX_RISK_ITEMS = 6;
const MAX_RISK_LABEL_CHARS = 80;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g;
const URLS = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+/gi;

function clean(s: unknown, max: number): string {
  if (typeof s !== 'string') return '';
  return s
    .replace(CONTROL_CHARS, ' ')
    .replace(URLS, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

function cleanList(items: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    const v = clean(it, maxChars);
    if (!v) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** Enforce hard caps on LLM output before it is stored or fed to a prompt. */
export function sanitizeClassification(raw: IntentClassification): IntentClassification {
  const seen = new Set<string>();
  const risk_areas: IntentClassification['risk_areas'] = [];
  for (const r of Array.isArray(raw.risk_areas) ? raw.risk_areas : []) {
    const label = clean(r?.label, MAX_RISK_LABEL_CHARS);
    if (!label) continue;
    const kind = IntentRiskKind.safeParse(r?.kind).data ?? 'other';
    const key = `${kind}:${label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    risk_areas.push({ label, kind });
    if (risk_areas.length >= MAX_RISK_ITEMS) break;
  }
  const conf = Number.isFinite(raw.confidence) ? Math.min(1, Math.max(0, raw.confidence)) : 0;
  return {
    intent: clean(raw.intent, MAX_INTENT_CHARS),
    in_scope: cleanList(raw.in_scope, MAX_SCOPE_ITEMS, MAX_SCOPE_CHARS),
    out_of_scope: cleanList(raw.out_of_scope, MAX_SCOPE_ITEMS, MAX_SCOPE_CHARS),
    risk_areas,
    confidence: conf,
  };
}

/** Make a string safe to embed in an `<untrusted source="…">` label. */
export function sanitizeLabel(s: string): string {
  return s
    .replace(CONTROL_CHARS, ' ')
    .replace(/["<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}
