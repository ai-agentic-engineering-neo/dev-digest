#!/usr/bin/env node
// Stop hook for the `implementer` subagent (in subagent frontmatter it runs as SubagentStop).
// Blocks the agent from finishing (exit 2, reasons on stderr) while either check fails:
//   1. typecheck — `typecheck` in every package with changed TypeScript/JS/config files;
//   2. skills    — every changed file's project skills (pr-self-review/routing.json, same routing code as the
//                  PR gate) were preloaded via the agent's `skills:` frontmatter or loaded with the Skill tool.
// After MAX_BLOCKS consecutive blocks it lets the agent stop, so a failure outside the plan cannot loop
// forever; the agent must then report it. Tests and lint:arch stay in the agent's prompt (Docker, speed).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { routeFile } from '../../skills/pr-self-review/scripts/lib/routing.mjs';
import { matchAny } from '../../skills/pr-self-review/scripts/lib/glob.mjs';

export const MAX_BLOCKS = 3;
/** Routed skills the implementer does not own: security review is done by a separate agent. */
export const NOT_IMPLEMENTER_SKILLS = new Set(['security']);
const CODE_FILE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$|(^|\/)(package\.json|tsconfig[^/]*\.json)$/;
const RUNNER = { server: 'pnpm', client: 'pnpm', 'reviewer-core': 'npm', e2e: 'npm' };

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
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (node.type === 'tool_use' && node.name === 'Skill' && typeof node.input?.skill === 'string') {
      found.add(node.input.skill.replace(/^\//, '').split(':').pop());
    }
    Object.values(node).forEach(visit);
  };
  for (const line of String(jsonl ?? '').split('\n')) {
    if (!line.trim()) continue;
    try {
      visit(JSON.parse(line));
    } catch {
      /* partial line while the transcript is being written */
    }
  }
  return found;
}

/** { path: [missing skills] } for changed files whose routed implementer skills were not loaded. */
export function missingSkills(paths, routing, have, readFile) {
  const missing = {};
  for (const p of paths) {
    if (matchAny(p, routing.ignore ?? []) || matchAny(p, routing.skip ?? [])) continue;
    const needed = routeFile(p, readFile(p), routing).filter((s) => !NOT_IMPLEMENTER_SKILLS.has(s));
    const lacking = needed.filter((s) => !have.has(s));
    if (lacking.length) missing[p] = lacking;
  }
  return missing;
}

function stateFile(input) {
  const dir = join(tmpdir(), 'devdigest-implementer-stop');
  mkdirSync(dir, { recursive: true });
  const id = String(input.agent_id || input.session_id || 'default').replace(/[^\w-]/g, '_');
  return join(dir, `${id}.json`);
}

function readCount(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8')).blocks ?? 0;
  } catch {
    return 0;
  }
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

function skillProblems(input, projectDir, paths) {
  const routing = JSON.parse(readOr(join(projectDir, '.claude/skills/pr-self-review/routing.json'), '{}'));
  if (!routing.skills) return null;
  const transcript = input.agent_transcript_path;
  if (!transcript || !existsSync(transcript)) return null; // cannot verify; the prompt rule still applies
  const have = new Set([
    ...preloadedSkills(readOr(join(projectDir, '.claude/agents/implementer.md'))),
    ...loadedSkills(readOr(transcript)),
  ]);
  const missing = missingSkills(paths, routing, have, (p) => readOr(join(projectDir, p)));
  return Object.keys(missing).length ? missing : null;
}

function main() {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.exit(0); // never trap the agent on a hook bug
  }
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const file = stateFile(input);
  let blocks = input.stop_hook_active ? readCount(file) : 0;

  let paths;
  try {
    paths = parsePorcelain(execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: projectDir, encoding: 'utf8' }));
  } catch {
    process.exit(0);
  }
  let missing = null;
  try {
    missing = skillProblems(input, projectDir, paths);
  } catch {
    missing = null; // a broken routing file must not trap the agent; pr-self-review reports it
  }
  const failed = packagesToCheck(paths).map((p) => runTypecheck(projectDir, p)).filter((r) => r.ok === false);

  if ((!failed.length && !missing) || blocks >= MAX_BLOCKS) {
    writeFileSync(file, JSON.stringify({ blocks: 0 }));
    process.exit(0);
  }
  blocks += 1;
  writeFileSync(file, JSON.stringify({ blocks }));
  const parts = [`Stop check ${blocks}/${MAX_BLOCKS} failed.`];
  if (missing) {
    parts.push(
      'Project skills not loaded for changed files (routing: .claude/skills/pr-self-review/routing.json). ' +
        'Load each with the Skill tool, re-check the listed files against its rules, fix what violates them, then finish:\n' +
        Object.entries(missing).map(([p, s]) => `  ${p} → ${s.join(', ')}`).join('\n'),
    );
  }
  if (failed.length) {
    parts.push(
      `Typecheck fails in: ${failed.map((f) => f.pkg).join(', ')}. Fix errors caused by your change. If an error is ` +
        'outside your plan, do not chase it: finish again and list it under "Not done / blockers" with the output.\n\n' +
        failed.map((f) => `── ${f.pkg} ──\n${f.out}`).join('\n\n'),
    );
  }
  process.stderr.write(parts.join('\n\n') + '\n');
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
