#!/usr/bin/env node
// PreToolUse Bash hook for the read-only reviewers (wired in their frontmatter with `--profile`).
// Base: the planner's read-only allowlist (planner-readonly-bash.mjs). Each profile adds exact command shapes:
//   --profile arch    architecture-reviewer: `pnpm lint:arch`, and depcruise with err/err-long/json output to stdout
//   --profile verify  plan-verifier: arch + typecheck, test, and `vitest run` without snapshot updates or output files
// Anything else is blocked with exit 2. "Read-only" means no source, baseline or snapshot writes: these commands
// still write caches (node_modules/.vite, .tsbuildinfo), and integration tests start containers.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkCommand } from './planner-readonly-bash.mjs';

const eq = (words, ...shape) => words.length === shape.length && shape.every((w, i) => words[i] === w);

function isLintArch(w) {
  return eq(w, 'pnpm', 'lint:arch') || eq(w, 'pnpm', 'run', 'lint:arch');
}

const DEPCRUISE_FLAGS = new Set(['--ignore-known', '--no-ignore-known']);
const DEPCRUISE_OUTPUT = new Set(['err', 'err-long', 'json']);
function isDepcruise(w) {
  if (!eq(w.slice(0, 3), 'pnpm', 'exec', 'depcruise')) return false;
  const rest = w.slice(3);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === 'src' || DEPCRUISE_FLAGS.has(a)) continue;
    if (a === '--config' && rest[i + 1] === '.dependency-cruiser.cjs') { i++; continue; }
    if (a === '--config=.dependency-cruiser.cjs') continue;
    if (a === '--output-type' && DEPCRUISE_OUTPUT.has(rest[i + 1])) { i++; continue; }
    if (a.startsWith('--output-type=') && DEPCRUISE_OUTPUT.has(a.slice('--output-type='.length))) continue;
    return false; // --output-to, -f, baseline output, unknown flags
  }
  return true;
}

function isTypecheck(w) {
  return eq(w, 'pnpm', 'typecheck') || eq(w, 'pnpm', 'run', 'typecheck') || eq(w, 'npm', 'run', 'typecheck');
}

function isTest(w) {
  return eq(w, 'pnpm', 'test') || eq(w, 'pnpm', 'run', 'test') || eq(w, 'npm', 'test') || eq(w, 'npm', 'run', 'test');
}

const VITEST_VALUE_FLAGS = new Set(['--exclude', '-t', '--testNamePattern']);
const VITEST_REPORTERS = new Set(['json', 'default', 'verbose', 'dot']);
const VITEST_BOOL_FLAGS = new Set(['--passWithNoTests', '--silent']);
function isVitestRun(w) {
  let rest;
  if (eq(w.slice(0, 4), 'pnpm', 'exec', 'vitest', 'run')) rest = w.slice(4);
  else if (eq(w.slice(0, 4), 'npx', '--no-install', 'vitest', 'run')) rest = w.slice(4);
  else return false;
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('-')) continue; // file or filter
    if (VITEST_BOOL_FLAGS.has(a)) continue;
    // A value never starts with '-': vitest would parse `-t -u` as two flags, so `-u` must be checked on its own.
    if (VITEST_VALUE_FLAGS.has(a) && rest[i + 1] !== undefined && !rest[i + 1].startsWith('-')) { i++; continue; }
    if (/^(--exclude|--testNamePattern)=/.test(a)) continue;
    if (a === '--reporter' && VITEST_REPORTERS.has(rest[i + 1])) { i++; continue; }
    if (a.startsWith('--reporter=') && VITEST_REPORTERS.has(a.slice('--reporter='.length))) continue;
    return false; // -u/--update, --outputFile, --watch, --coverage, --ui, unknown flags
  }
  return true;
}

export const PROFILES = {
  arch: [isLintArch, isDepcruise],
  verify: [isLintArch, isDepcruise, isTypecheck, isTest, isVitestRun],
};

/** @returns {string|null} reason to block, or null to allow */
export function checkReviewerCommand(cmd, profile) {
  const extra = PROFILES[profile] ?? [];
  return checkCommand(cmd, { allowSegment: (words) => extra.some((f) => f(words)) });
}

export function profileFromArgv(argv) {
  const i = argv.indexOf('--profile');
  return i >= 0 ? argv[i + 1] : undefined;
}

function main() {
  const profile = profileFromArgv(process.argv);
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.stderr.write('reviewer-readonly-bash: could not parse hook input; blocking.\n');
    process.exit(2);
  }
  if (input.tool_name !== 'Bash') process.exit(0);
  const reason = checkReviewerCommand(input.tool_input?.command, profile);
  if (!reason) process.exit(0);
  const extra =
    profile === 'verify'
      ? '`pnpm lint:arch`, `pnpm exec depcruise src …` (stdout only), `pnpm|npm typecheck`, `pnpm|npm test`, `pnpm exec vitest run <files>` (no -u, --outputFile, --coverage, watch)'
      : '`pnpm lint:arch`, `pnpm exec depcruise src --config .dependency-cruiser.cjs [--no-ignore-known] --output-type err|err-long|json`';
  process.stderr.write(
    `Blocked: reviewers are read-only (${reason}).\n` +
      `Allowed: git log/show/diff/grep/blame/status/…, ls, cat, head, tail, wc, grep, jq, find, diff, plus ${extra}.\n` +
      'Run checks from the package folder (`cd server && …`). If you need something else, list it under "Not verifiable".\n',
  );
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
