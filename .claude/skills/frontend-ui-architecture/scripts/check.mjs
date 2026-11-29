#!/usr/bin/env node
/**
 * frontend-ui-architecture: text-rule checker for client/src (rules the import
 * graph can't see). Import-boundary rules (I2–I4) are checked separately by
 * dependency-cruiser (client/.dependency-cruiser.cjs).
 *
 * Usage (from client/):
 *   node ../.claude/skills/frontend-ui-architecture/scripts/check.mjs [options]
 *     --root <dir>         client root (default: cwd)
 *     --update-baseline    write current counts to .fua-baseline.json
 *     --no-baseline        report every finding, ignore the baseline
 *     --json               machine-readable output (for PR Self Review)
 *     --summary            markdown table of totals per rule (README tracker)
 *
 * Ratchet: the baseline stores counts per rule per file. A file may never get
 * MORE findings for a rule than its baseline (new files start at 0), so legacy
 * code is tolerated while new drift fails. Exit 1 on any regression.
 *
 * Escape hatch: put `fua-allow: <RULE-ID> <reason>` in a comment on the
 * offending line or the line above it. Example:
 *   // fua-allow: FUA-S2 width is computed from the score at runtime
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f, d) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const ROOT = path.resolve(opt('--root', process.cwd()));
const SRC = path.join(ROOT, 'src');
const BASELINE = path.join(ROOT, '.fua-baseline.json');
const PAGE_MAX_LINES = 40;

if (!fs.existsSync(SRC)) {
  console.error(`check.mjs: no src/ under ${ROOT} (run from client/ or pass --root)`);
  process.exit(2);
}

/** @typedef {{rule:string, severity:string, file:string, line:number, message:string, fix:string}} Finding */

// ---- rules: per-line regex rules ------------------------------------------
const LINE_RULES = [
  {
    id: 'FUA-D1', severity: 'CRITICAL',
    applies: (f) => f !== 'src/lib/api.ts' && !f.startsWith('src/lib/hooks/'),
    re: /\bfetch\(|new EventSource\(/,
    message: 'network call outside the data layer',
    fix: 'call the API only from src/lib/api.ts and expose it through a hook in src/lib/hooks/<domain>.ts',
  },
  {
    id: 'FUA-D2', severity: 'HIGH',
    re: /queryKey:\s*\[/,
    message: 'inline query key array',
    fix: 'use the <domain>Keys factory exported from src/lib/hooks/<domain>.ts',
  },
  {
    id: 'FUA-D3', severity: 'HIGH',
    applies: (f) => !f.startsWith('src/lib/'),
    re: /\buseQueryClient\b/,
    message: 'cache access from a page/component',
    fix: 'move invalidation into the mutation hook (onSuccess) or expose a hook such as useRunSettled()',
  },
  {
    id: 'FUA-I1', severity: 'MEDIUM',
    re: /(from\s+|import\s*\(\s*|import\s+)["'](\.\.\/){3,}/,
    message: 'deep relative import',
    fix: 'import through @/…, @devdigest/ui or @devdigest/shared',
  },
  {
    id: 'FUA-S1', severity: 'MEDIUM',
    re: /["'`]#[0-9a-fA-F]{3,8}["'`]|\brgba?\(/,
    message: 'raw colour value',
    fix: 'use a theme token utility (bg-bg-surface, text-crit, border-border …) or add the token to vendor/ui/styles.css',
  },
  {
    id: 'FUA-S2', severity: 'MEDIUM',
    re: /style=\{\{/,
    message: 'inline style object',
    fix: 'use Tailwind classes; keep style={…} only for runtime-computed values (with fua-allow)',
  },
  {
    id: 'FUA-S3', severity: 'HIGH',
    re: /\b(window\.)?(confirm|alert)\(\s*["'`]|\b(title|subtitle|body|label|placeholder|aria-label|description)="[A-Za-z][^"{}]*\s[^"{}]*"|>\s*[A-Z][a-z]+(\s+[A-Za-z'’,]+){1,}[.!?…]?\s*</,
    message: 'hardcoded user-visible copy (heuristic)',
    fix: 'move the text to messages/en/<namespace>.json and read it with useTranslations()',
  },
];

// ---- rules: per-file rules -------------------------------------------------
const FILE_RULES = [
  {
    id: 'FUA-P1', severity: 'HIGH',
    applies: (f) => /^src\/app\/(.+\/)?page\.tsx$/.test(f),
    check: (f, lines) => {
      const n = lines.filter((l) => l.trim() !== '').length;
      return n > PAGE_MAX_LINES ? [{ line: 1, count: n - PAGE_MAX_LINES, message: `page.tsx has ${n} non-empty lines (max ${PAGE_MAX_LINES})` }] : [];
    },
    fix: 'keep page.tsx as params → <RouteView/>; move orchestration to _components/<Route>View/',
  },
  {
    id: 'FUA-S2', severity: 'MEDIUM',
    applies: (f) => /(^|\/)styles\.ts$/.test(f),
    check: () => [{ line: 1, count: 1, message: 'legacy styles.ts file' }],
    fix: 'migrate the component to Tailwind classes and delete styles.ts',
  },
  {
    id: 'FUA-C3', severity: 'MEDIUM',
    applies: (f) => /^src\/lib\/(utils|helpers)\.tsx?$/.test(f),
    check: () => [{ line: 1, count: 1, message: 'grab-bag lib/utils|helpers file' }],
    fix: 'name lib files by topic (format.ts, github-urls.ts …)',
  },
];

// ---- scan ------------------------------------------------------------------
function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const isIgnoredFile = (f) =>
  f.startsWith('src/vendor/') || f.startsWith('src/test/') || /\.test\.tsx?$/.test(f) || f.endsWith('.d.ts');

const allowed = (lines, i, id) => {
  const hit = (l) => l !== undefined && new RegExp(`fua-allow:\\s*${id}\\b`).test(l);
  return hit(lines[i]) || hit(lines[i - 1]);
};

/** @type {Finding[]} */
const findings = [];
/** counts[rule][file] = n */
const counts = {};
const bump = (rule, file, n = 1) => {
  counts[rule] ??= {};
  counts[rule][file] = (counts[rule][file] ?? 0) + n;
};

for (const abs of walk(SRC)) {
  const file = rel(abs);
  if (isIgnoredFile(file)) continue;
  const lines = fs.readFileSync(abs, 'utf8').split('\n');
  const isComment = (l) => /^\s*(\/\/|\*|\/\*)/.test(l);

  lines.forEach((line, i) => {
    if (isComment(line)) return;
    for (const r of LINE_RULES) {
      if (r.applies && !r.applies(file)) continue;
      if (!r.re.test(line) || allowed(lines, i, r.id)) continue;
      findings.push({ rule: r.id, severity: r.severity, file, line: i + 1, message: r.message, fix: r.fix });
      bump(r.id, file);
    }
  });
  for (const r of FILE_RULES) {
    if (!r.applies(file) || allowed(lines, 0, r.id)) continue;
    for (const v of r.check(file, lines)) {
      findings.push({ rule: r.id, severity: r.severity, file, line: v.line, message: v.message, fix: r.fix });
      bump(r.id, file, v.count);
    }
  }
}

// ---- baseline / ratchet ----------------------------------------------------
const totals = Object.fromEntries(
  Object.entries(counts).map(([rule, byFile]) => [rule, Object.values(byFile).reduce((a, b) => a + b, 0)]),
);

if (flag('--update-baseline')) {
  const sorted = Object.fromEntries(
    Object.keys(counts).sort().map((r) => [r, Object.fromEntries(Object.entries(counts[r]).sort())]),
  );
  fs.writeFileSync(BASELINE, JSON.stringify({ version: 1, generated: new Date().toISOString().slice(0, 10), counts: sorted }, null, 2) + '\n');
  console.log(`baseline written: ${rel(BASELINE)} (${Object.values(totals).reduce((a, b) => a + b, 0)} findings tolerated)`);
  process.exit(0);
}

const base = !flag('--no-baseline') && fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')).counts : {};
const regressions = []; // {rule, file, now, was}
const improved = [];
for (const [rule, byFile] of Object.entries(counts)) {
  for (const [file, n] of Object.entries(byFile)) {
    const was = base[rule]?.[file] ?? 0;
    if (n > was) regressions.push({ rule, file, now: n, was });
  }
}
for (const [rule, byFile] of Object.entries(base)) {
  for (const [file, was] of Object.entries(byFile)) {
    const now = counts[rule]?.[file] ?? 0;
    if (now < was) improved.push({ rule, file, now, was });
  }
}
const regressed = new Set(regressions.map((r) => `${r.rule}|${r.file}`));
const reported = findings.filter((f) => regressed.has(`${f.rule}|${f.file}`));

// ---- output ----------------------------------------------------------------
const SEV_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
const severityOf = (rule) => findings.find((f) => f.rule === rule)?.severity ?? 'MEDIUM';

if (flag('--summary')) {
  const rows = Object.keys(totals).sort((a, b) => SEV_ORDER[severityOf(a)] - SEV_ORDER[severityOf(b)] || a.localeCompare(b));
  console.log('| Rule | Severity | Findings | Files |\n|---|---|---|---|');
  for (const r of rows) {
    const n = findings.filter((f) => f.rule === r).length;
    console.log(`| ${r} | ${severityOf(r)} | ${n} | ${Object.keys(counts[r]).length} |`);
  }
  process.exit(0);
}

if (flag('--json')) {
  console.log(JSON.stringify({ ok: regressions.length === 0, regressions, findings: reported, improved, totals }, null, 2));
  process.exit(regressions.length === 0 ? 0 : 1);
}

reported.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || a.file.localeCompare(b.file) || a.line - b.line);
for (const f of reported) console.log(`${f.rule} · ${f.severity} · ${f.file}:${f.line} · ${f.message} → ${f.fix}`);
if (improved.length) {
  console.log(`\n✔ improved ${improved.length} rule/file pair(s) below the baseline. Lock it in: pnpm arch:check:baseline`);
}
if (regressions.length) {
  console.log(`\n✘ ${regressions.length} rule/file pair(s) above the baseline (${reported.length} findings shown).`);
  console.log('  Fix them, or add `// fua-allow: <RULE> <reason>` for a justified exception.');
  process.exit(1);
}
const tolerated = Object.values(totals).reduce((a, b) => a + b, 0);
console.log(`✔ frontend-ui-architecture: no new violations (${tolerated} legacy findings tolerated by the baseline).`);
