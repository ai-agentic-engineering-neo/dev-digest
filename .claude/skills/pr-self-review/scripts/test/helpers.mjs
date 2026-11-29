// Temp git repos for tests. Each repo has a `main` with a base commit and a feature branch checked out.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export function sh(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export function write(root, rel, content) {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
}

export function makeRepo({ base = {}, branch = 'feat/test-change' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pr-self-review-test-'));
  sh(root, 'init', '-q', '-b', 'main');
  sh(root, 'config', 'user.email', 'test@example.invalid');
  sh(root, 'config', 'user.name', 'Test User');
  sh(root, 'config', 'commit.gpgsign', 'false');
  write(root, '.gitignore', 'node_modules/\n');
  for (const [rel, content] of Object.entries(base)) write(root, rel, content);
  sh(root, 'add', '-A');
  sh(root, 'commit', '-q', '-m', 'base');
  sh(root, 'checkout', '-q', '-b', branch);
  const stateDir = join(root, '.git', 'pr-self-review');
  return {
    root,
    stateDir,
    write: (rel, content) => write(root, rel, content),
    commit: (msg = 'change') => {
      sh(root, 'add', '-A');
      sh(root, 'commit', '-q', '-m', msg);
    },
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

/** A runner for checks.mjs that never spawns anything. `codes` maps "pnpm typecheck" → exit code. */
export function stubRunner(codes = {}) {
  const calls = [];
  const run = (cmd, args) => {
    const key = `${cmd} ${args.join(' ')}`;
    calls.push(key);
    const code = codes[key] ?? 0;
    return { code, timedOut: false, spawnError: null, output: code ? `error from ${key}` : 'ok', durationMs: 1 };
  };
  run.calls = calls;
  return run;
}
