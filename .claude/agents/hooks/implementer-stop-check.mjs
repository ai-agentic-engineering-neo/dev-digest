#!/usr/bin/env node
// Finish check for the agents that edit code: `--agent implementer` (default) or `test-writer`. Wired on
// PreToolUse SubagentHandback (blocks the report's delivery, so the agent can still fix things) and on Stop
// (plain-text endings; after a delivered hand-back it only restores mutated files, see lib/hook-input.mjs).
// Blocks (exit 2, reasons on stderr) while a check of its profile fails:
//   1. typecheck — `typecheck` in every package with relevant changed TypeScript/JS/config files;
//   2. skills    — every relevant changed file's project skills (pr-self-review/routing.json, same routing code as
//                  the PR gate, plus profile extras) were preloaded via `skills:` or loaded with the Skill tool;
//   3. tests     — test-writer only: the changed unit test files pass (`vitest run <files>`, no *.it.test.ts);
//   4. mutants   — test-writer only: production files it mutated are restored from snapshots (lib/snapshots.mjs)
//                  before anything else, always, and the agent is told once.
// After MAX_BLOCKS consecutive blocks it lets the agent stop, so a failure outside the task cannot loop forever;
// the agent must then report it. The implementer's tests and lint:arch stay in its prompt (Docker, speed).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { routeFile } from '../../skills/pr-self-review/scripts/lib/routing.mjs';
import { matchAny } from '../../skills/pr-self-review/scripts/lib/glob.mjs';
import { toolUses } from './lib/transcript.mjs';
import { MAX_BLOCKS, stateFile, readBlocks, writeBlocks } from './lib/stop-state.mjs';
import { isTestPath, isUnitTestFile } from './lib/test-paths.mjs';
import { restoreSnapshots, clearSnapshots } from './lib/snapshots.mjs';
import { readTranscript, afterHandback } from './lib/hook-input.mjs';

export { MAX_BLOCKS };
/** Routed skills the implementer does not own: security review is done by a separate agent. */
export const NOT_IMPLEMENTER_SKILLS = new Set(['security']);

export const PROFILES = {
  implementer: {
    relevant: () => true,
    exempt: NOT_IMPLEMENTER_SKILLS,
    extraRoutes: [],
    runTests: false,
    snapshots: false,
    outside: 'list it under "Not done / blockers" with the output',
  },
  'test-writer': {
    relevant: isTestPath,
    // Component-writing skills: the PR gate still reviews tests with them, but they don't govern how to write tests.
    exempt: new Set(['security', 'react-best-practices', 'next-best-practices']),
    extraRoutes: [['server/test/**', 'onion-architecture']], // its "Tests per ring" section
    runTests: true,
    snapshots: true,
    outside: 'mark a test that exposes a production bug `it.fails(\'BUG?: …\')` and list it under "Suspected bugs"; never weaken the assertion',
  },
};
const CODE_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$|(^|\/)(package\.json|tsconfig[^/]*\.json)$/;
const RUNNER = { server: 'pnpm', client: 'pnpm', 'reviewer-core': 'npm', e2e: 'npm', mcp: 'npm' };

/** Changed paths from `git status --porcelain=v1 -z --untracked-files=all`; deleted files are dropped. */
export function parsePorcelain(out) {
  const entries = String(out).split('\0').filter(Boolean);
  const paths = [];
  for (let i = 0; i < entries.length; i++) {
    const status = entries[i].slice(0, 2);
    if (!status.includes('D')) paths.push(entries[i].slice(3));
    if (status.includes('R') || status.includes('C')) i++; // skip the rename source
  }
  return paths;
}

/** Packages whose typecheck must run for these changed paths (aliases ripple across packages). */
export function packagesToCheck(paths) {
  const pkgs = new Set();
  for (const p of paths) {
    if (!CODE_FILE.test(p)) continue;
    const top = p.split('/')[0];
    if (!(top in RUNNER)) continue;
    pkgs.add(top);
    // @devdigest/shared (server/src/vendor/shared) and @devdigest/reviewer-core are path aliases.
    if (p.startsWith('server/src/vendor/shared/')) pkgs.add('reviewer-core');
    if (p.startsWith('reviewer-core/src/')) pkgs.add('server');
  }
  return [...pkgs].sort();
}

/** Skill names from a `skills: a, b` (or YAML list) entry in an agent file's frontmatter. */
export function preloadedSkills(agentMd) {
  const text = String(agentMd ?? '');
  if (!text.startsWith('---')) return [];
  const fm = text.slice(3, text.indexOf('\n---', 3));
  const inline = fm.match(/^skills:[ \t]*(\S.*)$/m);
  if (inline) return inline[1].replace(/[[\]]/g, '').split(',').map((s) => s.trim()).filter(Boolean);
  const block = fm.match(/^skills:[ \t]*\n((?:[ \t]+-[ \t]*\S.*\n?)+)/m);
  return block ? block[1].split('\n').map((l) => l.replace(/^\s*-\s*/, '').trim()).filter(Boolean) : [];
}

/** Skills loaded with the Skill tool, from a JSONL transcript (tool_use blocks named "Skill"). */
export function loadedSkills(jsonl) {
  const found = new Set();
  for (const t of toolUses(jsonl)) {
    if (t.name === 'Skill' && typeof t.input?.skill === 'string') found.add(t.input.skill.replace(/^\//, '').split(':').pop());
  }
  return found;
}

/** { path: [missing skills] } for relevant changed files whose routed skills (per profile) were not loaded. */
export function missingSkills(paths, routing, have, readFile, profile = PROFILES.implementer) {
  const missing = {};
  for (const p of paths) {
    if (!profile.relevant(p)) continue;
    if (matchAny(p, routing.ignore ?? []) || matchAny(p, routing.skip ?? [])) continue;
    const routed = routeFile(p, readFile(p), routing);
    for (const [glob, skill] of profile.extraRoutes) if (matchAny(p, [glob])) routed.push(skill);
    const needed = [...new Set(routed)].filter((s) => !profile.exempt.has(s));
    const lacking = needed.filter((s) => !have.has(s));
    if (lacking.length) missing[p] = lacking;
  }
  return missing;
}

/** { package: [paths relative to the package] } of runnable unit test files among the changed paths. */
export function testFilesByPackage(paths) {
  const out = {};
  for (const p of paths) {
    if (!isUnitTestFile(p)) continue;
    const [pkg, ...rest] = p.split('/');
    (out[pkg] ??= []).push(rest.join('/'));
  }
  return out;
}

export function agentFromArgv(argv) {
  const i = argv.indexOf('--agent');
  return i >= 0 ? argv[i + 1] : 'implementer';
}

function readOr(path, fallback = '') {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return fallback;
  }
}

function runTypecheck(projectDir, pkg) {
  const cwd = join(projectDir, pkg);
  if (!existsSync(join(cwd, 'node_modules'))) return { pkg, skipped: 'node_modules missing' };
  const args = RUNNER[pkg] === 'pnpm' ? ['typecheck'] : ['run', 'typecheck'];
  try {
    execFileSync(RUNNER[pkg], args, { cwd, stdio: 'pipe', timeout: 120_000, encoding: 'utf8' });
    return { pkg, ok: true };
  } catch (e) {
    const out = `${e.stdout ?? ''}${e.stderr ?? ''}`.trim().split('\n').slice(-40).join('\n');
    return { pkg, ok: false, out: out || String(e.message) };
  }
}

function runTests(projectDir, pkg, files) {
  const cwd = join(projectDir, pkg);
  if (!existsSync(join(cwd, 'node_modules'))) return { pkg, skipped: 'node_modules missing' };
  const [cmd, args] = RUNNER[pkg] === 'pnpm' ? ['pnpm', ['exec', 'vitest', 'run', ...files]] : ['npx', ['--no-install', 'vitest', 'run', ...files]];
  try {
    execFileSync(cmd, args, { cwd, stdio: 'pipe', timeout: 300_000, encoding: 'utf8' });
    return { pkg, ok: true };
  } catch (e) {
    const out = `${e.stdout ?? ''}${e.stderr ?? ''}`.trim().split('\n').slice(-40).join('\n');
    return { pkg, ok: false, out: out || String(e.message) };
  }
}

function skillProblems(transcript, projectDir, paths, agent, profile) {
  const routing = JSON.parse(readOr(join(projectDir, '.claude/skills/pr-self-review/routing.json'), '{}'));
  if (!routing.skills) return null;
  if (!transcript) return null; // cannot verify; the prompt rule still applies
  const have = new Set([
    ...preloadedSkills(readOr(join(projectDir, `.claude/agents/${agent}.md`))),
    ...loadedSkills(transcript),
  ]);
  const missing = missingSkills(paths, routing, have, (p) => readOr(join(projectDir, p)), profile);
  return Object.keys(missing).length ? missing : null;
}

function main() {
  const agent = agentFromArgv(process.argv);
  const profile = PROFILES[agent];
  if (!profile) process.exit(0);
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.exit(0); // never trap the agent on a hook bug
  }
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const file = stateFile(input, agent);
  let blocks = readBlocks(input, file);

  // Mutants first, unconditionally: production code must end exactly as the snapshots recorded it.
  let restored = [];
  // Snapshots are cleared right after the restore: once the originals are back they are no longer needed, and
  // a SubagentStop that fires after SubagentHandback cannot make the agent continue (seen in 2.1.332).
  if (profile.snapshots && input.agent_id) {
    try {
      restored = restoreSnapshots(projectDir, input.agent_id);
      clearSnapshots(input.agent_id);
    } catch (e) {
      process.stderr.write(`Could not restore mutated files from snapshots: ${e.message}. Restore them by hand before finishing.\n`);
      process.exit(2);
    }
  }

  const transcript = readTranscript(input);
  if (afterHandback(input, transcript)) {
    writeBlocks(file, 0);
    process.exit(0); // checked at hand-back; after delivery only the restore above matters
  }

  let paths;
  try {
    paths = parsePorcelain(execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: projectDir, encoding: 'utf8' }));
  } catch {
    process.exit(0);
  }
  const relevant = paths.filter((p) => profile.relevant(p));
  let missing = null;
  try {
    missing = skillProblems(transcript, projectDir, paths, agent, profile);
  } catch {
    missing = null; // a broken routing file must not trap the agent; pr-self-review reports it
  }
  const failed = packagesToCheck(relevant).map((p) => runTypecheck(projectDir, p)).filter((r) => r.ok === false);
  const failedTests = profile.runTests
    ? Object.entries(testFilesByPackage(relevant)).map(([pkg, files]) => runTests(projectDir, pkg, files)).filter((r) => r.ok === false)
    : [];

  const clean = !failed.length && !failedTests.length && !missing && !restored.length;
  if (clean || blocks >= MAX_BLOCKS) {
    writeBlocks(file, 0);
    if (profile.snapshots && input.agent_id) clearSnapshots(input.agent_id);
    process.exit(0);
  }
  blocks += 1;
  writeBlocks(file, blocks);
  const parts = [`Stop check ${blocks}/${MAX_BLOCKS} failed (${agent}).`];
  if (restored.length) {
    parts.push(
      'Mutated production files were still changed and have been restored from snapshots:\n' +
        restored.map((p) => `  ${p}`).join('\n') +
        '\nRe-run the affected tests against the real code, and report each mutant as killed or survived.',
    );
  }
  if (missing) {
    parts.push(
      'Project skills not loaded for changed files (routing: .claude/skills/pr-self-review/routing.json). ' +
        'Load each with the Skill tool, re-check the listed files against its rules, fix what violates them, then finish:\n' +
        Object.entries(missing).map(([p, s]) => `  ${p} → ${s.join(', ')}`).join('\n'),
    );
  }
  if (failedTests.length) {
    parts.push(
      `Tests fail in: ${failedTests.map((f) => f.pkg).join(', ')}. Fix tests that are wrong; if a test is right and the ` +
        `code is wrong, ${profile.outside}.\n\n` + failedTests.map((f) => `── ${f.pkg} ──\n${f.out}`).join('\n\n'),
    );
  }
  if (failed.length) {
    parts.push(
      `Typecheck fails in: ${failed.map((f) => f.pkg).join(', ')}. Fix errors caused by your change. If an error is ` +
        `outside your task, do not chase it: finish again and ${PROFILES.implementer === profile ? profile.outside : 'list it under "Not covered" with the output'}.\n\n` +
        failed.map((f) => `── ${f.pkg} ──\n${f.out}`).join('\n\n'),
    );
  }
  process.stderr.write(parts.join('\n\n') + '\n');
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
