#!/usr/bin/env node
// PR self-review helper. Commands: collect | checks | record <findings.json> | check | hook
// State lives in the git dir, so it never becomes part of the diff it describes.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const SKILLS_DIR = '.claude/skills';
// Skills that are not code-review criteria.
const SKIP_SKILLS = new Set(['pr-self-review', 'mermaid-diagram', 'engineering-insights']);
// Still part of diff_hash, never sent to a reviewer.
const IGNORED = [
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/,
  /\.tsbuildinfo$/,
  /(^|\/)(node_modules|test-results|clones)\//,
  /\/migrations\/meta\//,
];
const TEST = /\.(test|spec)\.[cm]?[jt]sx?$/;
const CODE = /\.[cm]?[jt]sx?$/;

// paths: any match selects the file. content: tested against the text of code files.
// tests: test files are reviewed only by skills that set it.
const SKILL_MAP = {
  'next-best-practices': { paths: [/^client\/src\/app\//, /^client\/next\.config\.mjs$/] },
  'frontend-ui-architecture': { paths: [/^client\/.*\.[cm]?tsx?$/], tests: true },
  'react-best-practices': { paths: [/^client\/.*\.tsx$/] },
  'react-testing-library': { paths: [/^client\/.*\.(test|spec)\.tsx?$/], tests: true },
  'fastify-best-practices': { paths: [/^server\/src\/(modules|platform|adapters)\/.*\.ts$/, /^server\/src\/(app|server)\.ts$/] },
  'onion-architecture': { paths: [/^server\/src\/.*\.ts$/, /^reviewer-core\/src\/.*\.ts$/], tests: true },
  'drizzle-orm-patterns': { paths: [/^server\/src\/db\/.*\.ts$/], content: /from\s+['"]drizzle-orm/ },
  'postgresql-table-design': { paths: [/^server\/src\/db\/schema/, /^server\/src\/db\/migrations\/.*\.sql$/] },
  zod: { paths: [/\/vendor\/shared\/contracts\//], content: /from\s+['"]zod['"]/ },
  'typescript-expert': { paths: [/\.tsx?$/], tests: true },
  security: {
    paths: [/^(server|reviewer-core)\/.*\.ts$/],
    content: /dangerouslySetInnerHTML|process\.env|localStorage|\bfetch\(|\beval\(|child_process/,
  },
};

// Mirrors the unit jobs in .github/workflows (integration tests need Postgres, so they stay in CI).
const CHECKS = [
  { name: 'client: typecheck', when: /^client\//, cwd: 'client', cmd: 'pnpm typecheck' },
  { name: 'client: test', when: /^client\//, cwd: 'client', cmd: 'pnpm test' },
  { name: 'server: typecheck', when: /^(server|reviewer-core)\//, cwd: 'server', cmd: 'pnpm typecheck' },
  { name: 'server: unit tests', when: /^(server|reviewer-core)\//, cwd: 'server', cmd: "pnpm exec vitest run --exclude '**/*.it.test.ts'" },
  { name: 'reviewer-core: typecheck', when: /^(reviewer-core\/|server\/src\/vendor\/shared\/)/, cwd: 'reviewer-core', cmd: 'npm run typecheck' },
  { name: 'reviewer-core: test', when: /^(reviewer-core\/|server\/src\/vendor\/shared\/)/, cwd: 'reviewer-core', cmd: 'npm test' },
  { name: 'e2e: typecheck', when: /^e2e\//, cwd: 'e2e', cmd: 'npm run typecheck' },
];

const SEVERITIES = ['CRITICAL', 'WARNING', 'SUGGESTION'];
const SHARED = ['server/src/vendor/shared/', 'client/src/vendor/shared/'];

const git = (args) =>
  execFileSync('git', ['-c', 'core.quotePath=false', ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });

function die(msg) {
  process.stderr.write(`${msg}\n`);
  process.exit(1);
}

function block(msg) {
  process.stderr.write(`${msg}\n`);
  process.exit(2); // exit 2 = Claude Code PreToolUse hook blocks the tool call
}

function repo() {
  process.chdir(git(['rev-parse', '--show-toplevel']).trim());
  const gitDir = git(['rev-parse', '--absolute-git-dir']).trim();
  return { verdictPath: join(gitDir, 'pr-self-review.json'), checksPath: join(gitDir, 'pr-self-review.checks.json') };
}

function baseRef() {
  if (process.env.PR_SELF_REVIEW_BASE) return process.env.PR_SELF_REVIEW_BASE;
  try {
    git(['rev-parse', '--verify', '--quiet', 'origin/main']);
    return 'origin/main';
  } catch {
    return 'main';
  }
}

// Added-line ranges per file from a -U0 diff: Map<path, [start, end][]>.
function parseHunks(diff) {
  const out = new Map();
  let cur = null;
  let prev = '';
  for (const l of diff.split('\n')) {
    if (prev.startsWith('--- ') && l.startsWith('+++ ')) cur = l === '+++ /dev/null' ? null : l.slice(6);
    prev = l;
    const m = cur && /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (!m) continue;
    const start = Number(m[1]);
    const n = m[2] === undefined ? 1 : Number(m[2]);
    if (n > 0) (out.get(cur) ?? out.set(cur, []).get(cur)).push([start, start + n - 1]);
  }
  return out;
}

// Everything local vs the merge-base: commits, staged, unstaged, untracked.
function snapshot() {
  const ref = baseRef();
  const base = git(['merge-base', ref, 'HEAD']).trim();
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean).sort();
  const tracked = git(['diff', '--name-only', '-z', base]).split('\0').filter(Boolean);
  const hash = createHash('sha256').update(git(['diff', '--binary', '--no-color', '--no-ext-diff', base]));
  if (untracked.length) {
    const blobs = git(['hash-object', '--', ...untracked]).trim().split('\n');
    untracked.forEach((p, i) => hash.update(`\0${p}\0${blobs[i]}`));
  }
  const changed = parseHunks(git(['diff', '-U0', '--no-color', '--no-ext-diff', base]));
  for (const p of untracked) changed.set(p, 'all');
  return {
    ref,
    base,
    head: git(['rev-parse', 'HEAD']).trim(),
    diffHash: hash.digest('hex'),
    allPaths: [...new Set([...tracked, ...untracked])].sort(),
    changed,
  };
}

function matches(rule, path) {
  if (TEST.test(path) && !rule.tests) return false;
  if (rule.paths.some((re) => re.test(path))) return true;
  return Boolean(rule.content) && CODE.test(path) && rule.content.test(readFileSync(path, 'utf8'));
}

const applicableChecks = (paths) => CHECKS.filter((c) => paths.some((p) => c.when.test(p)));

function collect() {
  repo();
  const s = snapshot();
  const files = [...s.changed.keys()].filter((p) => !IGNORED.some((re) => re.test(p)) && existsSync(p)).sort();
  const installed = existsSync(SKILLS_DIR)
    ? readdirSync(SKILLS_DIR).filter((d) => existsSync(join(SKILLS_DIR, d, 'SKILL.md')))
    : [];

  const plan = [];
  for (const [skill, rule] of Object.entries(SKILL_MAP)) {
    if (!installed.includes(skill)) continue;
    const hits = files.filter((p) => matches(rule, p));
    if (hits.length) {
      plan.push({
        skill,
        skill_dir: join(SKILLS_DIR, skill),
        files: hits.map((p) => ({ path: p, changed_lines: s.changed.get(p) })),
      });
    }
  }

  const warnings = [];
  for (const p of s.allPaths) {
    const [from, to] = p.startsWith(SHARED[0]) ? SHARED : p.startsWith(SHARED[1]) ? [...SHARED].reverse() : [];
    if (!from) continue;
    const twin = to + p.slice(from.length);
    if (existsSync(twin) && !s.allPaths.includes(twin)) {
      warnings.push(`${p} changed but ${twin} did not (@devdigest/shared exists twice, see AGENTS.md)`);
    }
  }

  console.log(
    JSON.stringify(
      {
        base_ref: s.ref,
        base: s.base,
        head: s.head,
        diff_hash: s.diffHash,
        files,
        plan,
        unmapped_skills: installed.filter((d) => !SKILL_MAP[d] && !SKIP_SKILLS.has(d)),
        missing_skills: Object.keys(SKILL_MAP).filter((k) => !installed.includes(k)),
        warnings,
        checks: applicableChecks(s.allPaths).map((c) => `${c.name} (${c.cwd}: ${c.cmd})`),
      },
      null,
      2,
    ),
  );
}

function runChecks() {
  const r = repo();
  const before = snapshot();
  const results = [];
  for (const c of applicableChecks(before.allPaths)) {
    process.stderr.write(`> ${c.name}: ${c.cmd}\n`);
    const res = spawnSync(c.cmd, { cwd: c.cwd, shell: true, encoding: 'utf8', maxBuffer: 1 << 28 });
    const ok = res.status === 0;
    const out = `${res.stdout ?? ''}${res.stderr ?? ''}${res.error?.message ?? ''}`;
    results.push({ name: c.name, cmd: c.cmd, ok, tail: ok ? '' : out.trimEnd().split('\n').slice(-40).join('\n') });
  }
  const after = snapshot();
  if (after.diffHash !== before.diffHash) {
    results.push({ name: 'checks left the working tree unchanged', ok: false, tail: 'A check modified or created non-ignored files.' });
  }
  writeFileSync(r.checksPath, JSON.stringify({ diff_hash: after.diffHash, results }, null, 2));
  console.log(JSON.stringify(results, null, 2));
}

function validate(f, i) {
  const ok =
    f &&
    typeof f.skill === 'string' &&
    typeof f.file === 'string' &&
    typeof f.title === 'string' &&
    SEVERITIES.includes(f.severity) &&
    (f.line === null || Number.isInteger(f.line));
  if (!ok) die(`findings[${i}] is invalid: need {skill, file, line: int|null, severity: ${SEVERITIES.join('|')}, title}`);
  return { ...f, file: relative(process.cwd(), resolve(f.file)) }; // cwd is the repo root here
}

function waiverAt(file, line) {
  if (!existsSync(file)) return null;
  const lines = readFileSync(file, 'utf8').split('\n');
  for (const l of [lines[line - 1], lines[line - 2]]) {
    const m = /self-review-ignore:\s*(\S.*)/.exec(l ?? '');
    if (m) return m[1].trim();
  }
  return null;
}

function annotate(f, s) {
  const ranges = s.changed.get(f.file);
  // A null line in a changed file stays in the diff, so a CRITICAL without a line still blocks.
  const inDiff =
    f.line === null
      ? s.changed.has(f.file)
      : ranges === 'all' || (Array.isArray(ranges) && ranges.some(([a, b]) => f.line >= a && f.line <= b));
  const waived = inDiff ? waiverAt(f.file, f.line) : null;
  return {
    ...f,
    outside_diff: !inDiff,
    waived,
    blocking: f.severity === 'CRITICAL' && inDiff && !waived && f.verified !== false,
  };
}

function summary(verdict, checks, findings) {
  const count = (pred) => findings.filter(pred).length;
  const line = (f) => `- \`${f.file}${f.line ? `:${f.line}` : ''}\` [${f.skill}] ${f.title}${f.waived ? ` (waived: ${f.waived})` : ''}`;
  const section = (title, list) => (list.length ? [`\n### ${title}`, ...list.map(line)] : []);
  return [
    `## PR self-review: ${verdict}`,
    `Checks: ${checks.length ? checks.map((c) => `${c.ok ? 'pass' : 'FAIL'} ${c.name}`).join(' · ') : 'none applicable'}`,
    `Findings: ${count((f) => f.blocking)} blocking · ${count((f) => f.severity === 'CRITICAL')} critical · ` +
      `${count((f) => f.severity === 'WARNING')} warning · ${count((f) => f.severity === 'SUGGESTION')} suggestion · ` +
      `${count((f) => f.waived)} waived · ${count((f) => f.outside_diff)} outside diff`,
    ...section('Blocking', findings.filter((f) => f.blocking)),
    ...section('Warnings', findings.filter((f) => f.severity === 'WARNING' && !f.outside_diff)),
    ...section('Waived', findings.filter((f) => f.waived)),
    ...section('Pre-existing (outside the diff, not blocking)', findings.filter((f) => f.outside_diff && f.severity !== 'SUGGESTION')),
  ].join('\n');
}

function record(file) {
  if (!file) die('usage: pr-self-review.mjs record <findings.json>');
  const input = JSON.parse(readFileSync(file, 'utf8'));
  const r = repo();
  const s = snapshot();
  const checks = existsSync(r.checksPath) ? JSON.parse(readFileSync(r.checksPath, 'utf8')) : null;
  if (checks?.diff_hash !== s.diffHash) die('Checks are missing or stale for the current changes. Run `checks` first.');
  const findings = (input.findings ?? []).map(validate).map((f) => annotate(f, s));
  const failed = checks.results.filter((c) => !c.ok);
  const verdict = failed.length || findings.some((f) => f.blocking) ? 'FAIL' : 'PASS';
  writeFileSync(
    r.verdictPath,
    JSON.stringify(
      { verdict, diff_hash: s.diffHash, base: s.base, head: s.head, ts: new Date().toISOString(), checks: checks.results, findings },
      null,
      2,
    ),
  );
  console.log(summary(verdict, checks.results, findings));
}

function check() {
  const r = repo();
  const s = snapshot();
  const v = existsSync(r.verdictPath) ? JSON.parse(readFileSync(r.verdictPath, 'utf8')) : null;
  if (!v) block('No PR self-review for these changes. Run /pr-self-review first.');
  // The PR ships HEAD, so a PASS earned by uncommitted edits must not let older commits through.
  if (git(['status', '--porcelain']).trim()) block('Uncommitted changes: a PR ships only commits. Commit them, then re-run /pr-self-review.');
  if (v.diff_hash !== s.diffHash) block('The PR self-review is stale: the changes differ from what was reviewed. Re-run /pr-self-review.');
  if (v.verdict !== 'PASS') {
    const why = [
      ...v.checks.filter((c) => !c.ok).map((c) => `- failed check: ${c.name}`),
      ...v.findings.filter((f) => f.blocking).map((f) => `- CRITICAL ${f.file}:${f.line} [${f.skill}] ${f.title}`),
    ];
    block(`The PR self-review FAILED, so opening or merging a PR is blocked. Fix these and re-run /pr-self-review:\n${why.join('\n')}`);
  }
  console.log('PR self-review: PASS for the current changes.');
}

// PreToolUse hook on Bash: guard only `gh pr create|new|merge` (new = alias of create), let every other command through.
// Fails closed: once the command matches, any error blocks it (a non-2 exit would let it run).
function hook() {
  const raw = readFileSync(0, 'utf8');
  let cmd = raw; // unparseable input: match the raw text rather than allow blindly
  try {
    cmd = JSON.parse(raw).tool_input?.command ?? '';
  } catch {}
  // shortcut: matches `gh` only in command position, so a heredoc line starting with "gh pr create" still trips it; parse the shell if that bites.
  if (!/(^|[;&|(\n])\s*(\w+=\S*\s+)*gh\s+pr\s+(create|new|merge)\b/.test(cmd)) return;
  try {
    check();
  } catch (e) {
    block(`PR self-review gate could not verify the changes, so the command is blocked: ${e.message}`);
  }
}

const [command, arg] = process.argv.slice(2);
const commands = { collect, checks: runChecks, record: () => record(arg), check, hook };
if (!commands[command]) die('usage: pr-self-review.mjs collect | checks | record <findings.json> | check | hook');
commands[command]();
