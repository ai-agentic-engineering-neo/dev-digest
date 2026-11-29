#!/usr/bin/env node
/**
 * pr-self-review, step 1: collect the branch's changes, route files to review skills, run the
 * deterministic checks, render one reviewer prompt per (skill, file chunk).
 *
 * Usage (from anywhere inside the repo):
 *   node .claude/skills/pr-self-review/scripts/prepare.mjs [--base origin/main] [--quick] [--typecheck] [--no-cache]
 *
 *   --base <ref>   compare against merge-base(HEAD, ref); default from config.json
 *   --quick        deterministic checks only (enough for `git push`, not for opening a PR)
 *   --typecheck    also run `typecheck` of every touched package (slow)
 *   --no-cache     re-review every file even if unchanged since the last run
 *   --model <m>    run every reviewer and verifier on this model (haiku|sonnet|opus), e.g. a cheap test run
 *
 * Writes .claude/pr-self-review/run/plan.json and run/prompts/*.md.
 * Exit 0 = plan written; 2 = could not run (not a repo, base not found…).
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  SKILL_DIR, addedLines, changedFiles, fileHash, fingerprint, headSha, isDirty, loadConfig, matchesAny,
  readJson, repoRoot, resolveBase, run, skillVersion, skillsForFile, statePaths, writeJson,
} from './lib.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

let root;
try { root = repoRoot(); } catch { console.error('prepare: not inside a git repository.'); process.exit(2); }

const config = loadConfig();
const routing = readJson(join(SKILL_DIR, 'references', 'routing.json'));
const paths = statePaths(root);
const baseRef = opt('--base') ?? config.base;
const quick = flag('--quick');
const useCache = !flag('--no-cache');
const modelOverride = opt('--model');
if (modelOverride && !['haiku', 'sonnet', 'opus'].includes(modelOverride)) { console.error('prepare: --model must be haiku, sonnet or opus'); process.exit(2); }

let base;
try { base = resolveBase(root, baseRef); } catch (e) { console.error(`prepare: ${e.message}`); process.exit(2); }

// Fresh run directory; last-run.json (the cache and the gate's verdict) is kept.
rmSync(paths.runDir, { recursive: true, force: true });
for (const d of [paths.findingsDir, paths.verifyDir, paths.promptsDir]) mkdirSync(d, { recursive: true });

const files = changedFiles(root, base);
const head = headSha(root);
const dirty = isDirty(root);
const fp = fingerprint(root, base, files);
const warnings = [];

// ---------- routing ----------
const addedCache = new Map();
const getAddedFor = (f) => () => {
  if (!addedCache.has(f.path)) addedCache.set(f.path, addedLines(root, base, f));
  return addedCache.get(f.path);
};
const fileInfo = files.map((f) => {
  const skills = skillsForFile(routing, f, getAddedFor(f));
  return { ...f, hash: fileHash(root, f.path), skills };
});

// Every skill folder must be routed or explicitly listed as not a reviewer.
const skillsRoot = join(root, '.claude', 'skills');
const known = new Set([...Object.keys(routing.skills), ...routing.notReviewers]);
for (const name of existsSync(skillsRoot) ? readdirSync(skillsRoot) : []) {
  if (existsSync(join(skillsRoot, name, 'SKILL.md')) && !known.has(name)) {
    warnings.push(`unrouted skill "${name}": add it to references/routing.json (skills or notReviewers)`);
  }
}
for (const skill of Object.keys(routing.skills)) {
  if (!existsSync(join(skillsRoot, skill, 'SKILL.md'))) warnings.push(`routing.json names "${skill}" but .claude/skills/${skill}/SKILL.md does not exist`);
}

// ---------- groups + cache ----------
const last = readJson(paths.lastRun, {});
const cache = last.cache ?? {};
const groups = [];
const cachedFindings = [];
const bySkill = new Map();
for (const f of fileInfo) for (const s of f.skills) {
  if (!bySkill.has(s)) bySkill.set(s, []);
  bySkill.get(s).push(f);
}
for (const [skill, list] of [...bySkill.entries()].sort()) {
  const version = skillVersion(root, skill);
  const entry = cache[skill];
  const fresh = [];
  for (const f of list) {
    const hit = useCache && entry?.version === version && entry.files?.[f.path]?.hash === f.hash;
    if (hit) cachedFindings.push(...entry.files[f.path].findings.map((x) => ({ ...x, cached: true })));
    else fresh.push(f);
  }
  const chunk = config.maxFilesPerAgent;
  for (let i = 0; i < fresh.length; i += chunk) {
    const id = `${skill}-${groups.filter((g) => g.skill === skill).length + 1}`;
    groups.push({
      id, skill, version,
      model: modelOverride ?? routing.skills[skill].model ?? config.models.review,
      skillPath: `.claude/skills/${skill}/SKILL.md`,
      files: fresh.slice(i, i + chunk).map((f) => f.path),
      promptPath: join(paths.promptsDir, `${id}.md`),
      findingsPath: join(paths.findingsDir, `${id}.json`),
      status: quick ? 'skipped' : 'pending',
    });
  }
  const cachedCount = list.length - fresh.length;
  if (cachedCount) warnings.push(`${skill}: ${cachedCount} file(s) unchanged since last run, findings reused`);
}

// ---------- deterministic checks ----------
const checks = [];
const checkFindings = [];
const add = (f) => checkFindings.push({ source: 'check', confidence: 'high', ...f });
const live = fileInfo.filter((f) => f.status !== 'D');

// 1. Secrets: committed .env files and well-known key formats on added lines.
{
  const envFiles = live.filter((f) => /(^|\/)\.env(\.[^/]+)?$/.test(f.path) && !/\.(example|sample|template)$/.test(f.path));
  for (const f of envFiles) add({ skill: 'repo-rules', rule: 'no-env-files', severity: 'critical', file: f.path, line: 1,
    title: '.env file in the change', evidence: f.path, why: '.env files hold secrets (CLAUDE.md: Do not touch).', fix: 'Remove it from the commit; keep values in .env.example as placeholders.' });
  const SECRET = /(-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----|sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{40,}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,})/;
  let hits = 0;
  for (const f of live) {
    if (matchesAny(f.path, routing.exclude)) continue;
    try { if (statSync(join(root, f.path)).size > 1_000_000) continue; } catch { continue; }
    const lines = getAddedFor(f)().split('\n');
    lines.forEach((l) => {
      const m = l.match(SECRET);
      if (!m) return;
      hits++;
      add({ skill: 'repo-rules', rule: 'no-secrets', severity: 'critical', file: f.path, line: lineOf(f.path, l),
        title: 'Credential-like string added', evidence: `${m[0].slice(0, 12)}…`, why: 'A committed secret is leaked for good once pushed.', fix: 'Remove it, rotate the key, load it from env (.env.example documents the name).' });
    });
  }
  checks.push({ name: 'secrets', status: envFiles.length || hits ? 'fail' : 'pass' });
}

// 2. Already-applied migrations are immutable (CLAUDE.md: add a new one instead).
{
  const MIG = /^server\/src\/db\/migrations\/[^/]+\.sql$/;
  const bad = fileInfo.filter((f) => (MIG.test(f.path) && ['M', 'D'].includes(f.status)) || (f.status === 'R' && MIG.test(f.oldPath ?? '')));
  for (const f of bad) add({ skill: 'repo-rules', rule: 'immutable-migrations', severity: 'critical', file: f.oldPath ?? f.path, line: 1,
    title: `Applied migration ${f.status === 'D' ? 'deleted' : f.status === 'R' ? 'renamed' : 'modified'}`, evidence: f.oldPath ?? f.path,
    why: 'Databases that already ran it will never run the edit; schemas drift silently.', fix: 'Revert it and add a new migration (pnpm db:generate in server/).' });
  checks.push({ name: 'immutable-migrations', status: bad.length ? 'fail' : 'pass' });
}

// 3. @devdigest/shared exists twice; a contract change must land in both copies.
{
  const S = 'server/src/vendor/shared/', C = 'client/src/vendor/shared/';
  const changedSet = new Set(fileInfo.map((f) => f.path));
  let n = 0;
  for (const f of fileInfo) {
    const [mine, other] = f.path.startsWith(S) ? [S, C] : f.path.startsWith(C) ? [C, S] : [];
    if (!mine) continue;
    const twin = other + f.path.slice(mine.length);
    if (changedSet.has(twin) || !existsSync(join(root, twin))) continue;
    const a = existsSync(join(root, f.path)) ? readFileSync(join(root, f.path), 'utf8') : null;
    if (a !== null && a === readFileSync(join(root, twin), 'utf8')) continue; // the edit re-synced the copies
    n++;
    add({ skill: 'repo-rules', rule: 'shared-contract-both-copies', severity: 'critical', file: f.path, line: 1,
      title: 'Shared contract changed in one copy only', evidence: `${f.path} changed, ${twin} not`,
      why: 'server and client then disagree on the API shape (CLAUDE.md: apply a contract change to both copies).', fix: `Apply the same change to ${twin}.` });
  }
  checks.push({ name: 'shared-contract-both-copies', status: n ? 'fail' : 'pass' });
}

// 4. Onion layers (server/): dependency-cruiser via the onion-architecture skill's checker.
if (live.some((f) => /^server\/src\/.*\.ts$/.test(f.path))) {
  const checker = join(root, '.claude/skills/onion-architecture/scripts/check-layers.mjs');
  const r = existsSync(checker) ? run('node', [checker, '--base', base], { cwd: root }) : { code: 2, stdout: '', stderr: `${checker} not found` };
  // Exit 1 means "violations" only if the checker actually reported; a crash also exits 1.
  if (r.code === 2 || (r.code !== 0 && r.code !== 1) || !r.stdout.includes('check-layers:')) checks.push({ name: 'onion-layers', status: 'error', detail: tail(r.stderr || r.stdout) });
  else {
    let section = false, n = 0;
    for (const l of r.stdout.split('\n')) {
      if (l.startsWith('Violations introduced')) { section = true; continue; }
      if (l.startsWith('Pre-existing') || l.startsWith('check-layers:')) section = false;
      const m = section && l.match(/^\s*\[(error|warn)\] ([\w-]+): (\S+) → (.+)$/);
      if (!m || m[1] !== 'error') continue;
      n++;
      add({ skill: 'onion-architecture', rule: m[2], severity: 'critical', file: `server/${m[3]}`, line: importLine(`server/${m[3]}`, m[4]),
        title: `Layer violation: ${m[2]}`, evidence: `${m[3]} → ${m[4]}`, why: 'New import breaks the onion dependency rule (ADR 0001).', fix: 'Move the code to the ring that may import it; see onion-architecture SKILL.md "Which ring?".' });
    }
    checks.push({ name: 'onion-layers', status: r.code === 1 ? 'fail' : 'pass', detail: n ? `${n} new error-level violation(s)` : undefined });
  }
} else checks.push({ name: 'onion-layers', status: 'skipped' });

// 5. Client import boundaries (frontend-architecture's guard test).
if (live.some((f) => /^client\/src\/.*\.tsx?$/.test(f.path))) {
  const client = join(root, 'client');
  if (!existsSync(join(client, 'node_modules', '.bin', 'vitest'))) checks.push({ name: 'client-architecture', status: 'error', detail: 'client/node_modules missing: run `pnpm install` in client/' });
  else {
    const r = run('pnpm', ['exec', 'vitest', 'run', 'src/lib/architecture.test.ts'], { cwd: client });
    if (r.code === 0) checks.push({ name: 'client-architecture', status: 'pass' });
    else {
      checks.push({ name: 'client-architecture', status: 'fail' });
      add({ skill: 'frontend-architecture', rule: 'architecture-test', severity: 'critical', file: 'client/src/lib/architecture.test.ts', line: 1,
        title: 'Client import-boundary test fails', evidence: tail(r.stdout + r.stderr, 25),
        why: 'Import direction / barrel / default-export rules of ADR 0002 are broken; CI `client` will fail too.', fix: 'Read the failing assertion above and move or re-import the file as frontend-architecture says.' });
    }
  }
} else checks.push({ name: 'client-architecture', status: 'skipped' });

// 6. Optional typecheck of touched packages.
if (flag('--typecheck')) {
  for (const [pkg, cmd] of [['server', ['pnpm', 'typecheck']], ['client', ['pnpm', 'typecheck']], ['reviewer-core', ['npm', 'run', 'typecheck']]]) {
    if (!live.some((f) => f.path.startsWith(`${pkg}/`))) continue;
    const r = run(cmd[0], cmd.slice(1), { cwd: join(root, pkg) });
    const name = `typecheck:${pkg}`;
    if (r.code === 0) { checks.push({ name, status: 'pass' }); continue; }
    if (/Missing script|ERR_PNPM_NO_SCRIPT|command not found/.test(r.stderr + r.stdout)) { checks.push({ name, status: 'skipped', detail: 'no typecheck script' }); continue; }
    checks.push({ name, status: 'fail' });
    add({ skill: 'typescript-expert', rule: 'typecheck', severity: 'critical', file: `${pkg}/`, line: 1, title: `${pkg} does not typecheck`,
      evidence: tail(r.stdout + r.stderr, 20), why: 'CI fails on it.', fix: 'Fix the reported type errors.' });
  }
}

// 7. CLAUDE.md files stay under 100 lines (root CLAUDE.md rule).
for (const f of live.filter((x) => /(^|\/)CLAUDE\.md$/.test(x.path))) {
  const n = readFileSync(join(root, f.path), 'utf8').split('\n').length;
  if (n > 100) add({ skill: 'repo-rules', rule: 'claude-md-length', severity: 'medium', file: f.path, line: 100,
    title: `${f.path} has ${n} lines (limit 100)`, evidence: `${n} lines`, why: 'Long CLAUDE.md files get skimmed; rules stop being followed.', fix: 'Move detail into the package docs/ or insights.md.' });
}

// ---------- prompts ----------
const template = readFileSync(join(SKILL_DIR, 'references', 'reviewer-prompt.md'), 'utf8');
for (const g of groups) {
  const text = template
    .replaceAll('{{GROUP_ID}}', g.id)
    .replaceAll('{{SKILL}}', g.skill)
    .replaceAll('{{SKILL_PATH}}', g.skillPath)
    .replaceAll('{{BASE}}', base)
    .replaceAll('{{FILES}}', g.files.map((p) => `- \`${p}\``).join('\n'))
    .replaceAll('{{FILE_ARGS}}', g.files.map((p) => `'${p}'`).join(' '))
    .replaceAll('{{OUTPUT}}', g.findingsPath)
    .replaceAll('{{SEVERITY_PATH}}', join(SKILL_DIR, 'references', 'severity.md'))
    .replaceAll('{{SCHEMA_PATH}}', join(SKILL_DIR, 'references', 'finding.schema.json'));
  writeFileSync(g.promptPath, text);
}

const plan = {
  createdAt: new Date().toISOString(), mode: config.mode, quick, modelOverride: modelOverride ?? null,
  verifyModel: modelOverride ?? config.models.verify, baseRef, base, head, dirty, fingerprint: fp,
  files: fileInfo.map(({ path, status, oldPath, hash, skills }) => ({ path, status, oldPath, hash, skills })),
  groups, cachedFindings, checks, checkFindings, warnings,
};
writeJson(paths.plan, plan);

// ---------- summary ----------
const reviewable = fileInfo.filter((f) => f.skills.length);
console.log(`pr-self-review: base ${baseRef} (${base.slice(0, 8)}), HEAD ${head.slice(0, 8)}${dirty ? ' + uncommitted changes' : ''}`);
console.log(`files changed: ${fileInfo.length}, routed to skills: ${reviewable.length}, not reviewed by any skill: ${fileInfo.length - reviewable.length}`);
console.log('checks: ' + checks.map((c) => `${c.name}=${c.status}`).join(', '));
if (checkFindings.length) checkFindings.forEach((f) => console.log(`  [${f.severity}] ${f.rule} ${f.file}:${f.line} — ${f.title}`));
if (quick) console.log('quick mode: skill reviewers skipped.');
else if (groups.length) {
  console.log(`reviewer groups to run (${groups.length}):`);
  groups.forEach((g) => console.log(`  ${g.id} [model ${g.model}]: ${g.files.length} file(s) → prompt ${g.promptPath}`));
} else console.log('no reviewer groups to run.');
if (cachedFindings.length) console.log(`cached findings reused: ${cachedFindings.length}`);
warnings.forEach((w) => console.log(`warning: ${w}`));
console.log(`plan: ${paths.plan}`);

// ---------- helpers ----------
function tail(s, n = 15) { return s.trim().split('\n').slice(-n).join('\n'); }
function lineOf(path, text) {
  try { const i = readFileSync(join(root, path), 'utf8').split('\n').indexOf(text); return i >= 0 ? i + 1 : 1; } catch { return 1; }
}
function importLine(path, to) {
  const stem = to.replace(/\.(ts|js|mjs|cjs)$/, '').split('/').slice(-2).join('/').replace(/\/index$/, '');
  try {
    const lines = readFileSync(join(root, path), 'utf8').split('\n');
    const i = lines.findIndex((l) => /\bfrom\b|import\(|require\(/.test(l) && l.includes(stem.split('/').pop()));
    return i >= 0 ? i + 1 : 1;
  } catch { return 1; }
}
