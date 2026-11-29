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
 * Pure decision: may `action` go ahead given the last review state and the repo as it is now?
 * Returns { allow, reason }. `current` = { head, base, dirty }.
 */
export function gateDecision(state, current, action) {
  const rerun = action === 'pr' ? 'run /pr-self-review' : 'run /pr-self-review (or `prepare.mjs --quick` + `finalize.mjs` for a checks-only pass)';
  if (!state) return { allow: false, reason: `no self-review found for this branch — ${rerun}.` };
  if (state.head !== current.head) return { allow: false, reason: `the last self-review was for ${short(state.head)}, HEAD is now ${short(current.head)} — ${rerun}.` };
  if (state.base !== current.base) return { allow: false, reason: `the branch base moved (rebase/merge) since the last self-review — ${rerun}.` };
  if (action === 'pr' && state.scope !== 'full') return { allow: false, reason: 'only a quick (checks-only) self-review exists; opening or merging a PR needs the full review — run /pr-self-review.' };
  if (action === 'pr' && state.dirty) return { allow: false, reason: 'the last self-review included uncommitted changes; commit everything and run /pr-self-review again (unchanged files come from cache).' };
  if (state.verdict === 'incomplete') return { allow: false, reason: `the last self-review is incomplete: ${(state.incomplete ?? []).join('; ')} — fix that and re-run.` };
  if (state.verdict === 'block') {
    const list = (state.blocking ?? []).map((b) => `  - ${b.file}:${b.line} ${b.title} [${b.skill}] (${b.key})`).join('\n');
    return { allow: false, reason: `self-review found ${state.blocking?.length ?? 0} critical finding(s):\n${list}\nFix them and re-run /pr-self-review. A critical can only be waived by the user (see SKILL.md "Waivers").` };
  }
  return { allow: true, reason: `self-review ${state.verdict} at ${short(state.head)}` };
}
const short = (s) => String(s ?? '').slice(0, 8);

/** Hash of a skill's SKILL.md, so cached findings expire when the skill's rules change. */
export function skillVersion(root, skill) {
  const p = join(root, '.claude', 'skills', skill, 'SKILL.md');
  return existsSync(p) ? sha256(readFileSync(p, 'utf8')).slice(0, 12) : 'missing';
}
