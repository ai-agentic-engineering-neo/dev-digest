// Shared helpers for pr-self-review scripts. No dependencies: Node >= 22 built-ins only.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Run a command, return stdout. Node's own bin dir goes first on PATH so pnpm/npx from nvm resolve
 *  even in non-interactive shells (hooks, CI). */
export function sh(cmd, args, opts = {}) {
  const env = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ''}`, ...(opts.env ?? {}) };
  return execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], ...opts, env });
}

/** Like sh() but never throws: { code, stdout, stderr }. */
export function run(cmd, args, opts = {}) {
  try {
    return { code: 0, stdout: sh(cmd, args, opts), stderr: '' };
  } catch (err) {
    return { code: typeof err.status === 'number' ? err.status : 127, stdout: err.stdout?.toString() ?? '', stderr: err.stderr?.toString() ?? err.message };
  }
}

export function repoRoot(cwd = process.cwd()) {
  return sh('git', ['rev-parse', '--show-toplevel'], { cwd }).trim();
}

export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function readJson(path, fallback = undefined) {
  if (!existsSync(path)) return fallback;
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function writeJson(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

export function loadConfig() {
  return readJson(join(SKILL_DIR, 'config.json'));
}

/** Where run state lives (git-ignored). */
export function statePaths(root) {
  const dir = join(root, '.claude', 'pr-self-review');
  return {
    dir,
    runDir: join(dir, 'run'),
    plan: join(dir, 'run', 'plan.json'),
    findingsDir: join(dir, 'run', 'findings'),
    verifyDir: join(dir, 'run', 'verify'),
    promptsDir: join(dir, 'run', 'prompts'),
    lastRun: join(dir, 'last-run.json'),
    report: join(dir, 'report.md'),
    prBody: join(dir, 'pr-body.md'),
    waivers: join(dir, 'waivers.json'),
    feedback: join(dir, 'feedback.jsonl'),
  };
}

// ---------- git state ----------

export function resolveBase(root, baseRef) {
  const r = run('git', ['merge-base', 'HEAD', baseRef], { cwd: root });
  if (r.code !== 0) throw new Error(`cannot find merge-base of HEAD and ${baseRef}: ${r.stderr.trim()}`);
  return r.stdout.trim();
}

export const headSha = (root) => sh('git', ['rev-parse', 'HEAD'], { cwd: root }).trim();

/** This skill's own run state never counts as a change, even where .gitignore lacks the entry. */
const OWN_STATE = '.claude/pr-self-review/';

/** Uncommitted tracked changes or untracked files (outside .gitignore). */
export function isDirty(root) {
  return sh('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: root })
    .split('\n').filter(Boolean).some((l) => !l.slice(3).startsWith(OWN_STATE));
}

/**
 * Every change of the branch: commits since base + staged + unstaged + untracked.
 * Returns [{ path, status: 'A'|'M'|'D'|'R'|'?', oldPath? }].
 */
export function changedFiles(root, base) {
  const out = [];
  const lines = sh('git', ['diff', '--name-status', '-M', base], { cwd: root }).split('\n').filter(Boolean);
  for (const line of lines) {
    const parts = line.split('\t');
    const st = parts[0][0];
    if (st === 'R' || st === 'C') out.push({ path: parts[2], status: 'R', oldPath: parts[1] });
    else out.push({ path: parts[1], status: st === 'A' ? 'A' : st === 'D' ? 'D' : 'M' });
  }
  for (const p of sh('git', ['ls-files', '--others', '--exclude-standard'], { cwd: root }).split('\n').filter(Boolean)) {
    out.push({ path: p, status: '?' });
  }
  return out.filter((f) => !f.path.startsWith(OWN_STATE));
}

/**
 * Committed changes base..HEAD with the blob id of each file at HEAD: what a push or PR carries.
 * The working tree plays no part. Returns [{ path, status, oldPath?, hash }].
 */
export function headFiles(root, base) {
  const raw = sh('git', ['diff', '--raw', '--no-abbrev', '-z', '-M', base, 'HEAD'], { cwd: root }).split('\0');
  const out = [];
  for (let i = 0; i < raw.length - 1;) {
    const [, , , blob, st] = raw[i++].split(' ');
    const first = raw[i++];
    const moved = st[0] === 'R' || st[0] === 'C';
    const path = moved ? raw[i++] : first;
    const status = moved ? 'R' : st[0] === 'A' ? 'A' : st[0] === 'D' ? 'D' : 'M';
    out.push({ path, status, ...(moved ? { oldPath: first } : {}), hash: status === 'D' ? 'deleted' : blob });
  }
  return out.filter((f) => !f.path.startsWith(OWN_STATE));
}

/**
 * Lines added + removed in one file since `fromBlob` (the content last reviewed), or since base when
 * there is no such blob (never reviewed, or reviewed uncommitted content that git never stored).
 * Binary files count as infinitely large.
 */
export function changedLineCount(root, base, file, fromBlob) {
  const known = fromBlob && run('git', ['cat-file', '-e', fromBlob], { cwd: root }).code === 0;
  const range = known ? [fromBlob, file.hash] : ['-M', base, 'HEAD', '--', ...[file.oldPath, file.path].filter(Boolean)];
  const out = sh('git', ['diff', '--numstat', ...range], { cwd: root });
  return out.split('\n').filter(Boolean).reduce((n, l) => {
    const [a, d] = l.split('\t');
    return n + (a === '-' ? Infinity : Number(a) + Number(d));
  }, 0);
}

/** Content hash of a working-tree file ('deleted' if gone). Same as git's blob id. */
export function fileHash(root, path) {
  if (!existsSync(join(root, path))) return 'deleted';
  return sh('git', ['hash-object', '--', path], { cwd: root }).trim();
}

/** Fingerprint of the whole reviewed state: base + full diff + untracked contents. */
export function fingerprint(root, base, files) {
  const diff = sh('git', ['diff', '--binary', base], { cwd: root });
  const untracked = files.filter((f) => f.status === '?').map((f) => `${f.path}:${fileHash(root, f.path)}`).join('\n');
  return sha256(`${base}\n${diff}\n${untracked}`);
}

/** path → added lines of base..HEAD, from one git call (the hook has a time limit). */
export function addedByFile(root, base) {
  const diff = sh('git', ['-c', 'core.quotepath=false', 'diff', '-U0', '-M', '--no-color', '--no-ext-diff', '--src-prefix=a/', '--dst-prefix=b/', base, 'HEAD'], { cwd: root });
  const out = new Map();
  let path = null, inHunk = false;
  for (const l of diff.split('\n')) {
    if (l.startsWith('diff --git ')) { path = null; inHunk = false; }
    else if (l.startsWith('@@')) inHunk = true;
    else if (!inHunk && l.startsWith('+++ b/')) { path = l.slice(6).replace(/\t$/, ''); out.set(path, []); }
    else if (inHunk && path && l.startsWith('+')) out.get(path).push(l.slice(1));
  }
  return new Map([...out].map(([p, lines]) => [p, lines.join('\n')]));
}

/** Added lines of one file versus base (untracked → whole file). */
export function addedLines(root, base, file) {
  if (file.status === '?') {
    try { return readFileSync(join(root, file.path), 'utf8'); } catch { return ''; }
  }
  if (file.status === 'D') return '';
  const r = run('git', ['diff', '-U0', base, '--', file.path], { cwd: root });
  return r.stdout.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n');
}

// ---------- globs & routing ----------

/** Minimal glob → RegExp: `**` (any depth), `*` (one segment), `?`, `{a,b}`. Paths are repo-relative posix. */
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        // `**/` matches zero or more directories; a trailing `**` matches anything.
        if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const end = glob.indexOf('}', i);
      re += '(?:' + glob.slice(i + 1, end).split(',').map((s) => s.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|') + ')';
      i = end;
    } else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

const globCache = new Map();
export function matchesAny(path, globs = []) {
  return globs.some((g) => {
    if (!globCache.has(g)) globCache.set(g, globToRegExp(g));
    return globCache.get(g).test(path);
  });
}

/**
 * Which review skills apply to one changed file. A skill applies if ANY of its rules matches:
 * path in `include`, not in `exclude`, and (no `contentMatch`, or the regex hits the added lines).
 */
export function skillsForFile(routing, file, getAdded) {
  if (file.status === 'D' || matchesAny(file.path, routing.exclude)) return [];
  const hits = [];
  for (const [skill, def] of Object.entries(routing.skills)) {
    const ok = def.rules.some((rule) => {
      if (!matchesAny(file.path, rule.include)) return false;
      if (matchesAny(file.path, rule.exclude)) return false;
      if (!rule.contentMatch) return true;
      return new RegExp(rule.contentMatch, 'm').test(getAdded());
    });
    if (ok) hits.push(skill);
  }
  return hits;
}

// ---------- findings ----------

export const SEVERITIES = ['critical', 'high', 'medium', 'low'];
export const severityRank = (s) => { const i = SEVERITIES.indexOf(s); return i < 0 ? SEVERITIES.length : i; };

/** Stable id of a finding: survives line shifts, changes when the code or the rule changes. */
export function findingKey(f) {
  const evidence = String(f.evidence ?? '').replace(/\s+/g, ' ').trim();
  return sha256(`${f.skill}|${f.file}|${f.rule}|${evidence}`).slice(0, 12);
}

// ---------- gate ----------

/**
 * Which guarded action a shell command performs, or null. Quoted strings are blanked first so
 * `git commit -m "git push later"` does not count.
 *   'pr'   — gh pr create / ready / merge: needs a full, passing review of the committed HEAD
 *   'push' — git push: needs at least a quick (checks-only) passing review of HEAD
 */
export function guardedAction(command = '') {
  const s = command.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, "''");
  const start = String.raw`(?:^|[;&|(\s])`;
  if (new RegExp(`${start}gh\\s+pr\\s+(?:create|merge)\\b`).test(s)) return 'pr';
  if (new RegExp(`${start}gh\\s+pr\\s+ready\\b`).test(s) && !/--undo\b/.test(s)) return 'pr';
  if (new RegExp(`${start}git\\s+(?:-C\\s+\\S+\\s+)?push\\b`).test(s) && !/\s(?:--delete|-d)\s/.test(`${s} `)) return 'push';
  return null;
}

/**
 * Does the command move HEAD before the guarded action runs? The hook judges HEAD as it is *before*
 * the command, so `git commit … && git push` would push content nobody looked at.
 */
export function movesHead(command = '') {
  const s = command.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, "''");
  return /(?:^|[;&|(\s])git\s+(?:-C\s+\S+\s+)?(?:commit|merge|rebase|cherry-pick|revert|pull|am|reset)(?=$|[\s;&|)])/.test(s);
}

/** Skills whose review a PR cannot go without: `"tier": "blocking"` in routing.json. */
export function blockingRouting(routing) {
  return { ...routing, skills: Object.fromEntries(Object.entries(routing.skills).filter(([, d]) => d.tier === 'blocking')) };
}

/**
 * Compare HEAD with what has already been reviewed, by file content (blob id), not by commit.
 *   files     [{ path, oldPath?, hash, skills }]  `skills` = blocking skills that own the file
 *   cache     last-run.json → cache: { skill: { files: { path: { hash, findings } } } }
 *   blocking  last-run.json → blocking (covers findings a reviewer filed outside its file list)
 *   waivers   user-approved [{ key }]
 *   lines     (file, fromBlob?) → changed line count
 * Returns { criticals, uncovered, lines, small, why }. A cached review stays valid when a SKILL.md
 * changes: the gate asks whether this content was looked at; prepare.mjs decides what to re-review.
 */
export function assessCoverage({ files, cache = {}, blocking = [], waivers = [], lines, smallChange }) {
  const waived = new Set(waivers.map((w) => w.key));
  const open = (f) => f.severity === 'critical' && f.source !== 'check' && !waived.has(f.key);
  const criticals = new Map();
  const hadCritical = new Set();
  const live = new Map(files.map((f) => [f.path, f.hash]));
  for (const entry of Object.values(cache)) {
    for (const [path, reviewed] of Object.entries(entry.files ?? {})) {
      for (const x of (reviewed.findings ?? []).filter(open)) {
        hadCritical.add(path);
        if (live.get(path) === reviewed.hash) criticals.set(x.key, x);
      }
    }
  }
  for (const x of blocking.filter((b) => b.source !== 'check' && !waived.has(b.key))) {
    hadCritical.add(x.file);
    if (x.hash && live.get(x.file) === x.hash) criticals.set(x.key, x);
  }

  const uncovered = [];
  for (const f of files) {
    const missing = f.skills.filter((s) => cache[s]?.files?.[f.path]?.hash !== f.hash);
    if (!missing.length) continue;
    const counts = missing.map((s) => lines(f, cache[s]?.files?.[f.path]?.hash));
    uncovered.push({
      path: f.path, skills: missing, lines: Math.max(...counts),
      risky: matchesAny(f.path, smallChange.riskyPaths) || (f.oldPath ? matchesAny(f.oldPath, smallChange.riskyPaths) : false),
      hadCritical: hadCritical.has(f.path),
    });
  }
  const total = uncovered.reduce((n, u) => n + u.lines, 0);
  const why = [];
  if (uncovered.length > smallChange.maxFiles) why.push(`${uncovered.length} files (limit ${smallChange.maxFiles})`);
  if (total > smallChange.maxLines) why.push(`${total} changed lines (limit ${smallChange.maxLines})`);
  const risky = uncovered.filter((u) => u.risky).map((u) => u.path);
  if (risky.length) why.push(`risky path(s): ${risky.slice(0, 3).join(', ')}`);
  const again = uncovered.filter((u) => u.hadCritical).map((u) => u.path);
  if (again.length) why.push(`file(s) with an earlier critical finding: ${again.slice(0, 3).join(', ')}`);
  return { criticals: [...criticals.values()], uncovered, lines: total, small: why.length === 0, why };
}

/**
 * Pure decision. `checks` / `checkFindings` come from running the deterministic checks on HEAD now;
 * `coverage` from assessCoverage(). `push` needs no criticals and working checks; `pr` also needs
 * every unreviewed change to be small and safe. Returns { allow, status, reason, warning? }, with
 * status 'success' | 'failure' | 'pending' for the GitHub commit status.
 */
export function gateDecision({ action, checks, checkFindings, waivers = [], coverage }) {
  const waived = new Set(waivers.map((w) => w.key));
  const criticals = [
    ...checkFindings.filter((f) => f.severity === 'critical' && !waived.has(f.key ?? findingKey(f))),
    ...coverage.criticals,
  ];
  if (criticals.length) {
    const list = criticals.map((b) => `  - ${b.file}:${b.line} ${b.title} [${b.skill}] (${b.key ?? findingKey(b)})`).join('\n');
    return { allow: false, status: 'failure', reason: `${criticals.length} critical finding(s):\n${list}\nFix them; reviewer findings need /pr-self-review again. A critical can only be waived by the user (see SKILL.md "Waivers").` };
  }
  const broken = checks.filter((c) => c.status === 'error');
  if (broken.length) {
    return { allow: false, status: 'pending', reason: `check(s) could not run: ${broken.map((c) => `${c.name}: ${c.detail ?? ''}`.trim()).join('; ')}` };
  }
  const n = coverage.uncovered.length;
  if (!n) return { allow: true, status: 'success', reason: 'passed: all reviewed content, no critical findings' };
  const size = `${n} file(s), ${coverage.lines} changed line(s) not reviewed`;
  if (coverage.small) {
    return { allow: true, status: 'success', reason: `passed, small change: ${size}`, warning: `small change let through without review: ${coverage.uncovered.map((u) => u.path).join(', ')}` };
  }
  const pending = `review needed: ${size}; too much for the small-change allowance (${coverage.why.join('; ')}). Run /pr-self-review (already reviewed files come from cache).`;
  if (action === 'push') return { allow: true, status: 'pending', reason: pending, warning: `push allowed, but a PR is not yet: ${pending}` };
  return { allow: false, status: 'pending', reason: pending };
}

/** Hash of a skill's SKILL.md, so cached findings expire when the skill's rules change. */
export function skillVersion(root, skill) {
  const p = join(root, '.claude', 'skills', skill, 'SKILL.md');
  return existsSync(p) ? sha256(readFileSync(p, 'utf8')).slice(0, 12) : 'missing';
}
