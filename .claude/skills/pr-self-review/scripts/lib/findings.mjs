// Finding normalisation, stable ids, dedupe, waivers and the verdict.
import { shortHash } from './state.mjs';

export const SEVERITIES = ['CRITICAL', 'WARNING', 'SUGGESTION'];
const RANK = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

export function normalizeEvidence(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Stable while the offending code is unchanged: no line number (lines shift), evidence whitespace-normalised.
 * A waiver is bound to this id, so it stops applying as soon as the evidence changes.
 */
export function findingId(f) {
  if (f.source === 'deterministic') {
    // typecheck/test output changes run to run; those findings are not waivable, so title alone is enough.
    const ev = f.waivable === false ? '' : normalizeEvidence(f.evidence);
    return `D-${shortHash(f.check ?? '', f.file ?? '', normalizeEvidence(f.title), ev)}`;
  }
  if (f.source === 'spec') return `S-${shortHash(f.spec ?? '', normalizeEvidence(f.evidence))}`;
  return `F-${shortHash(f.skill ?? '', normalizeEvidence(f.rule).toLowerCase(), f.file ?? '', normalizeEvidence(f.evidence))}`;
}

/** Validate a reviewer's JSON. Returns { ok, error, review }. */
export function validateReview(json, expected = {}) {
  if (!json || typeof json !== 'object') return { ok: false, error: 'missing or not JSON' };
  if (!Array.isArray(json.findings)) return { ok: false, error: 'no "findings" array' };
  if (expected.skill && json.skill && json.skill !== expected.skill) return { ok: false, error: `skill is "${json.skill}", expected "${expected.skill}"` };
  const findings = [];
  for (const raw of json.findings) {
    if (!raw || typeof raw !== 'object' || !raw.file || !raw.title) continue;
    const severity = String(raw.severity ?? '').toUpperCase();
    findings.push({
      severity: SEVERITIES.includes(severity) ? severity : 'WARNING',
      rule: String(raw.rule ?? 'unspecified'),
      file: String(raw.file),
      line: Number.isFinite(Number(raw.line)) ? Number(raw.line) : null,
      title: String(raw.title),
      evidence: String(raw.evidence ?? ''),
      why: String(raw.why ?? ''),
      fix: String(raw.fix ?? ''),
      confidence: ['high', 'medium', 'low'].includes(raw.confidence) ? raw.confidence : 'medium',
    });
  }
  return { ok: json.status !== 'error', error: json.status === 'error' ? String(json.error ?? 'reviewer reported an error') : null, review: { ...json, findings } };
}

/** Spec criteria → WARNING findings (never CRITICAL). */
export function specFindings(specResult) {
  const out = [];
  for (const c of specResult.criteria ?? []) {
    const bad = c.status === 'missing' || c.status === 'partial' || c.contradicts === true;
    if (!bad) continue;
    out.push({
      source: 'spec',
      skill: 'spec',
      spec: specResult.spec,
      severity: 'WARNING',
      rule: `Spec: ${specResult.spec}`,
      file: specResult.spec,
      line: null,
      title: `${c.contradicts ? 'contradicts spec' : c.status}: ${c.criterion}`,
      evidence: String(c.criterion ?? ''),
      why: String(c.evidence ?? ''),
      fix: '',
      contradicts: c.contradicts === true,
      confidence: 'medium',
    });
  }
  return out;
}

/** Same file + line + rule from several skills → one finding with the highest severity. */
export function dedupe(findings) {
  const byKey = new Map();
  for (const f of findings) {
    const key = f.source === 'llm' && f.line != null ? `${f.file}|${f.line}|${normalizeEvidence(f.rule).toLowerCase()}` : `id|${f.id}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...f, skills: [f.skill] });
      continue;
    }
    const keep = RANK[f.severity] < RANK[prev.severity] ? { ...f, skills: prev.skills } : prev;
    if (!keep.skills.includes(f.skill)) keep.skills.push(f.skill);
    byKey.set(key, keep);
  }
  return [...byKey.values()].sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0));
}

export function applyWaivers(findings, waivers = []) {
  const byId = new Map(waivers.map((w) => [w.id, w]));
  return findings.map((f) => {
    const w = byId.get(f.id);
    if (w && f.severity === 'CRITICAL' && f.waivable !== false) return { ...f, waived: { reason: w.reason, by: w.by, at: w.at } };
    return f;
  });
}

export function countFindings(findings) {
  const c = { critical: 0, warning: 0, suggestion: 0, waived: 0 };
  for (const f of findings) {
    if (f.severity === 'CRITICAL' && f.waived) c.waived++;
    else c[f.severity.toLowerCase()]++;
  }
  return c;
}

/** BLOCK beats INCOMPLETE beats PASS. */
export function verdictFor(counts, incomplete = []) {
  if (counts.critical > 0) return 'BLOCK';
  if (incomplete.length) return 'INCOMPLETE';
  return 'PASS';
}
