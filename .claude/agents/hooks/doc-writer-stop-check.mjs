#!/usr/bin/env node
// Claim-grounding check for the `doc-writer` subagent (decision D8). Wired on PreToolUse SubagentHandback (blocks
// the report's delivery) and on Stop (plain-text endings; a no-op after a delivered hand-back).
// Every inline code span on a line the doc-writer added to a doc file must name something that exists:
//   path        `server/src/app.ts`, `server/src/app.ts:42`, `src/lib/api.ts` (repo-, doc- or basename-relative)
//   route       `/agents/:id`                     → found verbatim in non-Markdown files
//   identifier  `assemblePrompt`, `useAgentStats()`, `NEXT_PUBLIC_API_BASE`, `PROFILES.implementer`
//   alias       `@devdigest/shared`               → found verbatim in non-Markdown files
// Plain words, commands, globs, placeholders (`<module>`, `…`) and fenced blocks (Mermaid, shell) are skipped.
// Heuristic: it fails open on errors and stops blocking after MAX_BLOCKS (lib/stop-state.mjs).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { MAX_BLOCKS, stateFile, readBlocks, writeBlocks } from './lib/stop-state.mjs';
import { parsePorcelain } from './implementer-stop-check.mjs';
import { isDocPath } from './doc-writer-guard.mjs';
import { readTranscript, afterHandback } from './lib/hook-input.mjs';

const FILE_EXT = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|json|md|ya?ml|sql|sh|css|html|toml|env\.example)$/;
const IDENT = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*(\(\))?$/;

/** Classify one inline code span; null = not a checkable claim. */
export function classifySpan(raw) {
  const s = String(raw).trim();
  if (!s || s.length > 120) return null;
  if (/[\s<>…*'"={}]|\.\.\.|:\/\//.test(s) || s.startsWith('-') || s.startsWith('~')) return null;
  if (s.startsWith('@') && s.includes('/')) return { kind: 'alias', value: s };
  if (s.startsWith('/') && s.length > 1) return { kind: 'route', value: s };
  const path = s.replace(/:\d+(-\d+)?$/, '');
  if (path.includes(':')) return null; // docker image tags, schemes
  if ((path.includes('/') || FILE_EXT.test(path)) && /[a-z.]/.test(path)) return { kind: 'path', value: path };
  if (IDENT.test(s)) {
    const id = s.replace(/\(\)$/, '');
    const codeLike = /[._]/.test(id) || /\(\)$/.test(s) || /[a-z][A-Z]/.test(id);
    return codeLike ? { kind: 'identifier', value: id } : null;
  }
  return null;
}

/** Added line numbers (1-based) from `git diff -U0` output for one file. */
export function addedLines(diff) {
  const lines = new Set();
  for (const m of String(diff).matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    for (let i = 0; i < count; i++) lines.add(start + i);
  }
  return lines;
}

/** Claims in `md` on the given lines (all lines when `only` is null), skipping fenced code blocks. */
export function extractClaims(md, only = null) {
  const claims = [];
  let fenced = false;
  String(md).split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      return;
    }
    if (fenced || (only && !only.has(i + 1))) return;
    for (const m of line.matchAll(/`([^`\n]+)`/g)) {
      const c = classifySpan(m[1]);
      if (c) claims.push({ ...c, span: m[1], line: i + 1 });
    }
  });
  return claims;
}

/** @param resolvers {{ pathExists(value, docRel): boolean, codeHas(term, { word }): boolean }} */
export function unresolved(claims, docRel, { pathExists, codeHas }) {
  return claims.filter((c) => {
    if (c.kind === 'path') return !pathExists(c.value, docRel);
    if (c.kind === 'route' || c.kind === 'alias') return !codeHas(c.value, { word: false });
    const segs = c.value.split('.');
    return [segs[0], segs[segs.length - 1]].some((seg) => !codeHas(seg, { word: true }));
  });
}

/**
 * Does `value` name a file or folder? Tried relative to the repo root, to the doc's folder and each of its ancestors
 * (module-relative paths like `src/lib/api.ts` in client/README.md), then as a shorthand suffix of a repo file
 * (`modules/reviews/run-executor.ts`, `.it.test.ts`) or folder (`../reviewer-core/src`).
 */
export function pathResolves(value, docRel, { exists, files }) {
  const v = value.replace(/^(\.\.?\/)+/, '').replace(/\/$/, '');
  if (!v) return true;
  let dir = dirname(docRel);
  for (;;) {
    if (exists(join(dir === '.' ? '' : dir, v))) return true;
    if (dir === '.' || dir === '' || dir === '/') break;
    dir = dirname(dir);
  }
  return files().some((f) => f === v || f.endsWith(`/${v}`) || (v.startsWith('.') && !v.includes('/') && f.endsWith(v)) || f.startsWith(`${v}/`) || f.includes(`/${v}/`));
}

export function repoResolvers(projectDir) {
  let list = null;
  const files = () => {
    if (list) return list;
    const out = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: projectDir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    list = out.split('\n').filter(Boolean);
    return list;
  };
  const exists = (rel) => existsSync(join(projectDir, rel));
  return {
    pathExists: (value, docRel) => pathResolves(value, docRel, { exists, files }),
    codeHas: (term, { word }) =>
      spawnSync('git', ['grep', '--untracked', '-q', '-F', ...(word ? ['-w'] : []), '-e', term, '--', '.', ':(exclude)*.md'], { cwd: projectDir }).status === 0,
  };
}

function main() {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.exit(0);
  }
  if (afterHandback(input, readTranscript(input))) process.exit(0); // checked at hand-back; the agent cannot continue now
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const file = stateFile(input, 'doc-writer');
  let blocks = readBlocks(input, file);
  const problems = {};
  try {
    const status = execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd: projectDir, encoding: 'utf8' });
    const untracked = new Set(status.split('\0').filter((e) => e.startsWith('??')).map((e) => e.slice(3)));
    const resolvers = repoResolvers(projectDir);
    for (const rel of parsePorcelain(status).filter(isDocPath)) {
      const md = readFileSync(join(projectDir, rel), 'utf8');
      const only = untracked.has(rel) ? null : addedLines(execFileSync('git', ['diff', '-U0', 'HEAD', '--', rel], { cwd: projectDir, encoding: 'utf8' }));
      const bad = unresolved(extractClaims(md, only), rel, resolvers);
      if (bad.length) problems[rel] = bad;
    }
  } catch {
    process.exit(0); // heuristic check: never trap the agent on a hook error
  }
  if (!Object.keys(problems).length || blocks >= MAX_BLOCKS) {
    writeBlocks(file, 0);
    process.exit(0);
  }
  blocks += 1;
  writeBlocks(file, blocks);
  process.stderr.write(
    `Claim check ${blocks}/${MAX_BLOCKS} failed: these code references in docs you wrote were not found in the repository.\n` +
      Object.entries(problems).map(([rel, bad]) => `${rel}\n` + bad.map((c) => `  line ${c.line}: \`${c.span}\` (${c.kind})`).join('\n')).join('\n') +
      '\n\nFix the name or path, or delete the claim if that behaviour is not implemented. Never drop the backticks just ' +
      'to pass this check; if a span is really a plain term and not code, rephrase it. Record every fix in "Claims checked".\n',
  );
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
