#!/usr/bin/env node
/**
 * pr-self-review, last step: merge reviewer + check findings, ground and verify criticals,
 * apply inline ignores and waivers, compute the verdict, write report + gate state.
 *
 * Usage:
 *   node .claude/skills/pr-self-review/scripts/finalize.mjs --verify-prompts   # list criticals that need a verifier
 *   node .claude/skills/pr-self-review/scripts/finalize.mjs                    # final verdict
 *
 * The gate does not read the verdict: it re-checks HEAD against the cache written here (evaluate.mjs).
 * Exit (final mode): 0 = pass · 1 = blocked (critical findings) · 3 = incomplete (a reviewer, a check or a
 * verification is missing) · 2 = could not run.
 * The verdict is computed here, in code, never by the model.
 */
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  SEVERITIES, SKILL_DIR, findingKey, readJson, repoRoot, run, severityRank, statePaths, writeJson,
} from './lib.mjs';

const args = process.argv.slice(2);
let root;
try { root = repoRoot(); } catch { console.error('finalize: not inside a git repository.'); process.exit(2); }
const paths = statePaths(root);
const plan = readJson(paths.plan);
if (!plan) { console.error('finalize: no plan. Run prepare.mjs first.'); process.exit(2); }

const notes = [];
const incomplete = [];

// ---------- collect ----------
const reviewed = []; // groups whose findings file was valid
let findings = [...plan.checkFindings, ...plan.cachedFindings.map((f) => ({ ...f }))];
for (const g of plan.groups) {
  if (g.status === 'skipped') continue;
  if (!existsSync(g.findingsPath)) { incomplete.push(`reviewer ${g.id} wrote no findings file`); continue; }
  let data;
  try { data = JSON.parse(readFileSync(g.findingsPath, 'utf8')); } catch (e) { incomplete.push(`reviewer ${g.id}: invalid JSON (${e.message})`); continue; }
  const list = Array.isArray(data) ? data : data.findings;
  if (!Array.isArray(list)) { incomplete.push(`reviewer ${g.id}: expected { "findings": [...] }`); continue; }
  if (data.status === 'error') { incomplete.push(`reviewer ${g.id} reported an error: ${data.error ?? 'no detail'}`); continue; }
  reviewed.push(g);
  for (const raw of list) {
    const f = normalize(raw, g);
    if (f) findings.push(f); else notes.push(`${g.id}: dropped a finding without file/title`);
  }
}
for (const c of plan.checks) if (c.status === 'error') incomplete.push(`check ${c.name} could not run: ${c.detail ?? ''}`.trim());

for (const f of findings) f.key ??= findingKey(f);

// ---------- grounding: only changed lines may block ----------
const ranges = new Map();
for (const f of findings) {
  if (f.severity !== 'critical' || f.source === 'check') continue;
  if (f.confidence !== 'high') { demote(f, 'high', 'critical needs high confidence'); continue; }
  if (!touchesChange(f)) demote(f, 'high', 'not on a line this change adds or modifies');
}

// ---------- dedupe across skills ----------
findings.sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
const kept = [];
for (const f of findings) {
  const twin = kept.find((k) => k.file === f.file && Math.abs((k.line ?? 0) - (f.line ?? 0)) <= 3 && k.skill !== f.skill
    && (k.rule === f.rule || overlap(k.title, f.title) >= 0.5 || sameCode(k.evidence, f.evidence)));
  if (twin) { twin.alsoBy = [...new Set([...(twin.alsoBy ?? []), f.skill])]; continue; }
  kept.push(f);
}
findings = kept;

// ---------- verification of model-reported criticals ----------
const needVerify = findings.filter((f) => f.severity === 'critical' && f.source !== 'check' && !f.verification);
if (args.includes('--verify-prompts')) {
  const tpl = readFileSync(join(SKILL_DIR, 'references', 'verifier-prompt.md'), 'utf8');
  mkdirSync(paths.promptsDir, { recursive: true });
  for (const f of needVerify) {
    const p = join(paths.promptsDir, `verify-${f.key}.md`);
    writeFileSync(p, tpl.replaceAll('{{KEY}}', f.key).replaceAll('{{BASE}}', plan.base)
      .replaceAll('{{FINDING_JSON}}', JSON.stringify(f, null, 2)).replaceAll('{{OUTPUT}}', join(paths.verifyDir, `${f.key}.json`)));
    console.log(`verify ${f.key} [model ${plan.verifyModel ?? 'opus'}]: ${f.skill} ${f.file}:${f.line} — ${f.title}\n  prompt: ${p}`);
  }
  if (!needVerify.length) console.log('no critical findings need verification.');
  process.exit(0);
}
for (const f of needVerify) {
  const v = readJson(join(paths.verifyDir, `${f.key}.json`));
  if (!v || !['confirmed', 'rejected'].includes(v.verdict)) { incomplete.push(`critical ${f.key} (${f.file}:${f.line}) was not verified`); continue; }
  f.verification = { verdict: v.verdict, reason: v.reason ?? '' };
  if (v.verdict === 'rejected') {
    demote(f, SEVERITIES.includes(v.severity) && v.severity !== 'critical' ? v.severity : 'medium', `verifier: ${v.reason ?? 'rejected'}`);
    feedback({ event: 'critical-rejected', skill: f.skill, rule: f.rule, key: f.key, reason: v.reason ?? '' });
  }
}

// ---------- inline ignores (non-critical) and waivers (critical, user-approved) ----------
const waivers = readJson(paths.waivers, []);
for (const f of findings) {
  if (f.severity === 'critical') {
    const w = waivers.find((x) => x.key === f.key);
    if (w) f.waived = w.reason;
  } else if (inlineIgnored(f)) f.ignored = true;
}

// ---------- verdict ----------
const active = findings.filter((f) => !f.waived && !f.ignored);
const counts = Object.fromEntries(SEVERITIES.map((s) => [s, active.filter((f) => f.severity === s).length]));
const blocking = active.filter((f) => f.severity === 'critical');
const verdict = incomplete.length ? 'incomplete' : blocking.length ? 'block' : 'pass';

// ---------- cache (per skill, per file) ----------
const last = readJson(paths.lastRun, {});
const cache = last.cache ?? {};
const live = new Map(plan.files.map((f) => [f.path, f.hash]));
for (const g of reviewed) {
  for (const skill of g.skills) {
    // The skill version is kept per file: entries of other files may come from older rules.
    const old = cache[skill] ?? { files: {} };
    const entry = { version: g.versions[skill], files: {} };
    for (const [p, e] of Object.entries(old.files)) entry.files[p] = { ...e, version: e.version ?? old.version };
    for (const p of g.coverage[skill]) {
      entry.files[p] = { hash: live.get(p), version: g.versions[skill], findings: findings.filter((f) => f.skill === skill && f.file === p && !f.cached && f.source !== 'check').map(stripRunFields) };
    }
    cache[skill] = entry;
  }
}
for (const e of Object.values(cache)) for (const p of Object.keys(e.files)) if (!live.has(p)) delete e.files[p];

const scope = plan.quick ? 'quick' : plan.deep ? 'deep' : 'full';
const state = {
  version: 2, generatedAt: new Date().toISOString(), mode: plan.mode, scope, verdict,
  baseRef: plan.baseRef, base: plan.base, head: plan.head, dirty: plan.dirty, fingerprint: plan.fingerprint,
  counts, blocking: blocking.map((f) => ({ key: f.key, file: f.file, line: f.line, title: f.title, skill: f.skill, severity: f.severity, source: f.source, hash: live.get(f.file) })),
  incomplete, cache,
};
writeJson(paths.lastRun, state);
writeFileSync(paths.report, renderReport());
writeFileSync(paths.prBody, renderPrBody());

console.log(`verdict: ${verdict.toUpperCase()} (${scope} review, mode ${plan.mode})`);
console.log(`findings: ${SEVERITIES.map((s) => `${counts[s]} ${s}`).join(', ')}` +
  `; waived ${findings.filter((f) => f.waived).length}, ignored inline ${findings.filter((f) => f.ignored).length}`);
incomplete.forEach((r) => console.log(`incomplete: ${r}`));
blocking.forEach((f) => console.log(`BLOCKING ${f.key} ${f.file}:${f.line} [${f.skill}] ${f.title}`));
if (plan.dirty) console.log('note: uncommitted changes were reviewed; committing exactly this content needs no new run (the gate compares file content).');
console.log(`report: ${paths.report}`);
process.exit(verdict === 'pass' ? 0 : verdict === 'block' ? 1 : 3);

// ---------- helpers ----------
function normalize(raw, g) {
  if (!raw || typeof raw !== 'object' || !raw.file || !raw.title) return null;
  const sev = String(raw.severity ?? 'medium').toLowerCase();
  const file = String(raw.file).replace(/^\.\//, '');
  const covers = (k) => g.coverage[k]?.includes(file);
  const skill = covers(raw.skill) ? raw.skill : g.skills.find(covers) ?? g.skills[0];
  return {
    source: 'review', skill, file, line: Number.isInteger(raw.line) ? raw.line : null,
    rule: String(raw.rule ?? 'unspecified'), severity: SEVERITIES.includes(sev) ? sev : 'medium',
    confidence: ['high', 'medium', 'low'].includes(raw.confidence) ? raw.confidence : 'medium',
    title: String(raw.title), evidence: raw.evidence ?? '', why: raw.why ?? '', fix: raw.fix ?? '',
  };
}
function demote(f, to, why) { f.demotedFrom = f.severity; f.severity = to; f.demotedBecause = why; }
function stripRunFields(f) { const { cached, alsoBy, waived, ignored, ...rest } = f; return rest; }
function overlap(a = '', b = '') {
  const A = new Set(a.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []), B = new Set(b.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}
/** Two reviewers quoting the same code (one quote contains the other) describe the same problem. */
function sameCode(a = '', b = '') {
  const n = (s) => String(s).replace(/\s+/g, ' ').trim();
  const [x, y] = [n(a), n(b)];
  if (x.length < 12 || y.length < 12) return false;
  return x.includes(y) || y.includes(x);
}
function touchesChange(f) {
  const file = plan.files.find((x) => x.path === f.file);
  if (!file) return false;
  if (file.status === '?' || file.status === 'A') return true;
  if (f.line == null) return false;
  if (!ranges.has(f.file)) {
    const out = run('git', ['diff', '-U0', plan.base, '--', f.file], { cwd: root }).stdout;
    ranges.set(f.file, [...out.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => [Number(m[1]), Number(m[1]) + Math.max(Number(m[2] ?? 1), 1) - 1]));
  }
  return ranges.get(f.file).some(([a, b]) => f.line >= a - 3 && f.line <= b + 3);
}
function inlineIgnored(f) {
  if (f.line == null) return false;
  try {
    const lines = readFileSync(join(root, f.file), 'utf8').split('\n');
    const around = lines.slice(Math.max(0, f.line - 3), f.line).join('\n');
    const m = [...around.matchAll(/self-review-ignore\(([^)]+)\)\s*:\s*\S/g)];
    return m.some((x) => x[1].split(',').map((s) => s.trim()).some((id) => id === f.rule || id === f.key));
  } catch { return false; }
}
function feedback(entry) {
  mkdirSync(paths.dir, { recursive: true });
  appendFileSync(paths.feedback, JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n');
}
function line(f) {
  const where = `\`${f.file}${f.line ? `:${f.line}` : ''}\``;
  const by = [f.skill, ...(f.alsoBy ?? [])].join(', ');
  const extra = [f.cached && 'cached', f.demotedFrom && `was ${f.demotedFrom}: ${f.demotedBecause}`].filter(Boolean).join('; ');
  return `- **${f.title}** — ${where} · _${by}_ · \`${f.key}\`${extra ? ` (${extra})` : ''}\n` +
    (f.why ? `  - Why: ${f.why}\n` : '') + (f.fix ? `  - Fix: ${f.fix}\n` : '') +
    (f.evidence && String(f.evidence).includes('\n') ? `  \`\`\`\n${String(f.evidence).split('\n').map((l) => '  ' + l).join('\n')}\n  \`\`\`\n` : '');
}
function renderReport() {
  const head = { pass: '✅ PASS', block: '⛔ BLOCKED', incomplete: '⚠️ INCOMPLETE' }[verdict];
  let md = `# PR self-review — ${head}\n\n`;
  md += `Base \`${plan.baseRef}\` (${plan.base.slice(0, 8)}) → HEAD ${plan.head.slice(0, 8)}${plan.dirty ? ' + uncommitted changes' : ''} · ${plan.quick ? 'quick (checks only)' : scope} review · mode \`${plan.mode}\` · ${new Date().toISOString()}\n\n`;
  md += `| critical | high | medium | low |\n|---|---|---|---|\n| ${SEVERITIES.map((s) => counts[s]).join(' | ')} |\n\n`;
  if (incomplete.length) md += `## Incomplete\n\n${incomplete.map((r) => `- ${r}`).join('\n')}\n\n`;
  for (const s of SEVERITIES) {
    const list = active.filter((f) => f.severity === s);
    if (list.length) md += `## ${s[0].toUpperCase() + s.slice(1)} (${list.length})\n\n${list.map(line).join('')}\n`;
  }
  const waived = findings.filter((f) => f.waived), ignored = findings.filter((f) => f.ignored);
  if (waived.length) md += `## Waived criticals\n\n${waived.map((f) => `- \`${f.key}\` ${f.file}:${f.line} ${f.title} — ${f.waived}`).join('\n')}\n\n`;
  if (ignored.length) md += `## Ignored inline\n\n${ignored.map((f) => `- \`${f.key}\` ${f.file}:${f.line} ${f.title} (${f.rule})`).join('\n')}\n\n`;
  md += `## Coverage\n\n`;
  md += `- Checks: ${plan.checks.map((c) => `${c.name} ${c.status}`).join(' · ')}\n`;
  md += `- Reviewers: ${plan.groups.length ? plan.groups.map((g) => `${g.id} (${g.files.length} files, ${g.status === 'skipped' ? 'skipped' : reviewed.includes(g) ? 'done' : 'missing'})`).join(' · ') : 'none needed'}\n`;
  if (!plan.quick && plan.skipped?.length) md += `- Not run (non-blocking, add --deep): ${plan.skipped.map((x) => `${x.skill} (${x.files} files)`).join(', ')}\n`;
  const unrouted = plan.files.filter((f) => !f.skills.length && f.status !== 'D').map((f) => f.path);
  if (unrouted.length) md += `- Not covered by any skill: ${unrouted.slice(0, 20).map((p) => `\`${p}\``).join(', ')}${unrouted.length > 20 ? ` … +${unrouted.length - 20}` : ''}\n`;
  plan.warnings.forEach((w) => { md += `- Warning: ${w}\n`; });
  notes.forEach((n) => { md += `- Note: ${n}\n`; });
  return md;
}
function renderPrBody() {
  const waived = findings.filter((f) => f.waived), ignored = findings.filter((f) => f.ignored);
  let md = `### Self-review\n\n${verdict === 'pass' ? '✅' : '⛔'} \`pr-self-review\` ${scope} review at ${plan.head.slice(0, 8)}: `;
  md += `${SEVERITIES.map((s) => `${counts[s]} ${s}`).join(', ')}.\n`;
  const skills = [...new Set(plan.groups.filter((g) => g.status !== 'skipped').flatMap((g) => g.skills))];
  if (skills.length) md += `Skills: ${skills.join(', ')}.\n`;
  if (waived.length) md += `\nWaived criticals (approved by the author):\n${waived.map((f) => `- ${f.file}:${f.line} ${f.title} — ${f.waived}`).join('\n')}\n`;
  if (ignored.length) md += `\nIgnored inline: ${ignored.length} finding(s) (\`self-review-ignore\`).\n`;
  return md;
}
