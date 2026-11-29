// File locations, hashing and JSON IO for the per-worktree state dir.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCRIPTS_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SKILL_DIR = resolve(SCRIPTS_DIR, '..');
export const RESULT_VERSION = 1;

export function sha256(...parts) {
  const h = createHash('sha256');
  for (const p of parts) h.update(p ?? '');
  return h.digest('hex');
}

export function shortHash(...parts) {
  return sha256(...parts).slice(0, 8);
}

export function paths(stateDir) {
  const run = join(stateDir, 'run');
  return {
    stateDir,
    run,
    plan: join(run, 'plan.json'),
    checks: join(run, 'checks.json'),
    merged: join(run, 'merged.json'),
    prompts: join(run, 'prompts'),
    diffs: join(run, 'diffs'),
    reviews: join(run, 'reviews'),
    specs: join(run, 'specs'),
    verify: join(run, 'verify'),
    cache: join(stateDir, 'cache'),
    result: join(stateDir, 'result.json'),
    report: join(stateDir, 'report.md'),
    summary: join(stateDir, 'pr-summary.md'),
    waivers: join(stateDir, 'waivers.json'),
    hookLog: join(stateDir, 'hook.log'),
  };
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function resetDir(dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

export function readJson(path, fallback = null) {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(path, data) {
  ensureDir(dirname(path));
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
}

export function writeText(path, text) {
  ensureDir(dirname(path));
  writeFileSync(path, text);
}

export function readText(path, fallback = '') {
  return existsSync(path) ? readFileSync(path, 'utf8') : fallback;
}

export function loadRouting(path = join(SKILL_DIR, 'routing.json')) {
  const raw = readFileSync(path, 'utf8');
  return { config: JSON.parse(raw), hash: sha256(raw), path };
}

/** "server/src/x.ts" → "server" when it is a known module, else null. */
export function moduleOf(path, modules) {
  const first = path.split('/')[0];
  return modules.includes(first) ? first : null;
}

/** Fill a prompt template: drop the leading <!-- … --> doc comment, replace {{KEY}} placeholders. */
export function fillTemplate(templateText, vars) {
  const body = templateText.replace(/^\s*<!--[\s\S]*?-->\s*/, '');
  return body.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

/** File-system-safe id for buckets and findings. */
export function safeId(s) {
  return s.replace(/[^a-zA-Z0-9._-]+/g, '_');
}

export function parseArgs(argv, booleans = []) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) args[k] = v;
      else if (!booleans.includes(k) && argv[i + 1] && !argv[i + 1].startsWith('--')) args[k] = argv[++i];
      else args[k] = true;
    } else args._.push(a);
  }
  return args;
}
