#!/usr/bin/env node
// Report check for the read-only reviewers: `--agent architecture-reviewer|plan-verifier`. Wired twice:
// PreToolUse SubagentHandback (blocks delivery, so the agent can still fix the report) and Stop (plain-text
// endings). After a delivered hand-back it does nothing (lib/hook-input.mjs).
// Checks the shape of the final report, not its judgement:
//   architecture-reviewer  if server/src changed, lint:arch or depcruise was actually run; every finding cites
//                          path:line in its Location or Evidence column
//   plan-verifier          every plan step **S<n>** from the brief has a matrix row; verdicts use the fixed
//                          vocabulary; every `Met` row carries evidence (path:line or a backticked command) in its
//                          Evidence column, so a backticked word in the Requirement column does not count
// Fails open when the report or transcript is missing, and stops blocking after MAX_BLOCKS (lib/stop-state.mjs).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { firstUserText, toolUses } from './lib/transcript.mjs';
import { readTranscript, hookReport, afterHandback } from './lib/hook-input.mjs';
import { MAX_BLOCKS, stateFile, readBlocks, writeBlocks } from './lib/stop-state.mjs';
import { parsePorcelain } from './implementer-stop-check.mjs';

export const VERDICTS = ['Met', 'Partially met', 'Not met', 'Not verifiable', 'Needs runtime'];
const LOC = /[\w./@[\]()-]+\.[A-Za-z]{1,5}:\d+/;
const BACKTICKED = /`[^`]+`/;
const EARLY_EXIT = /Clarification needed|Nothing to review|Nothing implemented/i;

const norm = (s) => String(s).replace(/[*`]/g, '').trim();

/** Cells of a markdown table row. An escaped `\|` (e.g. a piped command in backticks) stays inside its cell. */
export function cells(row) {
  return row.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim());
}

const SEPARATOR = /^\s*\|\s*:?-{3,}/;

/** Every markdown table in `text`: normalised header cells ([] when there is no header) and its data rows. */
export function tables(text) {
  const lines = String(text ?? '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*\|/.test(lines[i])) continue;
    const table = { header: [], rows: [] };
    if (SEPARATOR.test(lines[i + 1] ?? '')) {
      table.header = cells(lines[i]).map(norm);
      i += 2;
    }
    for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) if (!SEPARATOR.test(lines[i])) table.rows.push(lines[i]);
    out.push(table);
  }
  return out;
}

/**
 * Text of the row's cells under headers matching `re`, so a backticked word in another column (e.g. Requirement)
 * cannot pass as evidence. Without a matching header: `fallback(row)`.
 */
export function columnText(header, row, re, fallback) {
  const idx = header.flatMap((h, i) => (re.test(h) ? [i] : []));
  if (!idx.length) return fallback(row);
  const c = cells(row);
  return idx.map((i) => c[i] ?? '').join(' | ');
}

/** Data rows of every markdown table in `text` (header and separator rows dropped). */
export function tableRows(text) {
  const lines = String(text ?? '').split('\n');
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*\|/.test(lines[i])) continue;
    if (/^\s*\|\s*:?-{3,}/.test(lines[i])) continue;
    if (/^\s*\|\s*:?-{3,}/.test(lines[i + 1] ?? '')) continue; // header row
    rows.push(lines[i]);
  }
  return rows;
}

/** Text of a `### <heading>` section, up to the next ## or ### heading. */
export function section(text, heading) {
  const lines = String(text ?? '').split('\n');
  const start = lines.findIndex((l) => new RegExp(`^#{2,3}\\s+${heading}\\b`, 'i').test(l));
  if (start < 0) return '';
  const out = [];
  for (let i = start + 1; i < lines.length && !/^#{2,3}\s/.test(lines[i]); i++) out.push(lines[i]);
  return out.join('\n');
}

/** @returns {string[]} problems */
export function checkArchReport(report, { serverChanged, ranLint }) {
  const problems = [];
  if (serverChanged && ranLint === false) {
    problems.push('server/src changed, but neither `cd server && pnpm lint:arch` nor depcruise was run. Run it and report it under "Deterministic checks".');
  }
  for (const { header, rows } of tables(section(report, 'Findings'))) {
    for (const row of rows) {
      const c = cells(row);
      if (c.every((x) => /^(none|—|-|)$/i.test(norm(x)))) continue;
      const evidence = columnText(header, row, /^(location|evidence)$/i, (r) => r);
      if (!LOC.test(evidence)) problems.push(`Finding ${norm(c[0]) || '(no id)'} has no path:line in its Location or Evidence column.`);
    }
  }
  return problems;
}

export function stepIds(brief) {
  return [...new Set([...String(brief ?? '').matchAll(/\*\*S(\d+)\b/g)].map((m) => `S${m[1]}`))];
}

/** @returns {string[]} problems */
export function checkVerifierReport(report, brief) {
  const problems = [];
  const rows = tables(report).flatMap(({ header, rows: rs }) =>
    rs.filter((r) => /^[STRO]\d+\b/.test(norm(cells(r)[0]))).map((row) => ({ header, row })),
  );
  const ids = new Set(rows.map(({ row }) => norm(cells(row)[0]).match(/^[STRO]\d+/)[0]));
  const missing = stepIds(brief).filter((s) => !ids.has(s));
  if (missing.length) problems.push(`No matrix row for plan step(s): ${missing.join(', ')}.`);
  const vocab = new Map(VERDICTS.map((v) => [v.toLowerCase(), v]));
  for (const { header, row } of rows) {
    const c = cells(row);
    const id = norm(c[0]);
    const verdict = c.map((x) => vocab.get(norm(x).toLowerCase())).find(Boolean);
    if (!verdict) {
      problems.push(`${id}: verdict must be one of ${VERDICTS.join(' | ')}.`);
      continue;
    }
    // Evidence column only; without an Evidence header, the last cell (the report format puts Evidence last).
    const evidence = columnText(header, row, /^evidence$/i, (r) => cells(r).at(-1) ?? '');
    if (verdict === 'Met' && !LOC.test(evidence) && !BACKTICKED.test(evidence)) {
      problems.push(`${id}: "Met" without evidence in the Evidence column (path:line or a backticked command).`);
    }
  }
  return problems;
}

function changedPaths(cwd) {
  const paths = new Set();
  try {
    execFileSync('git', ['diff', '--name-only', 'origin/main...HEAD'], { cwd, encoding: 'utf8' }).split('\n').filter(Boolean).forEach((p) => paths.add(p));
  } catch {
    /* no origin/main: working tree only */
  }
  try {
    parsePorcelain(execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], { cwd, encoding: 'utf8' })).forEach((p) => paths.add(p));
  } catch {
    /* not a git checkout */
  }
  return [...paths];
}

export function agentFromArgv(argv) {
  const i = argv.indexOf('--agent');
  return i >= 0 ? argv[i + 1] : undefined;
}

function main() {
  const agent = agentFromArgv(process.argv);
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.exit(0); // never trap the agent on a hook bug
  }
  const transcript = readTranscript(input);
  if (afterHandback(input, transcript)) process.exit(0); // checked at hand-back; the agent cannot continue now
  const report = hookReport(input, transcript);
  if (!report || EARLY_EXIT.test(report.slice(0, 400))) process.exit(0);

  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  let problems = [];
  if (agent === 'architecture-reviewer') {
    const serverChanged = changedPaths(projectDir).some((p) => p.startsWith('server/src/'));
    const ranLint = transcript ? toolUses(transcript).some((t) => t.name === 'Bash' && /lint:arch|depcruise/.test(String(t.input?.command ?? ''))) : undefined;
    problems = checkArchReport(report, { serverChanged, ranLint });
  } else if (agent === 'plan-verifier') {
    problems = checkVerifierReport(report, firstUserText(transcript));
  } else {
    process.exit(0);
  }

  const file = stateFile(input, agent);
  let blocks = readBlocks(input, file);
  if (!problems.length || blocks >= MAX_BLOCKS) {
    writeBlocks(file, 0);
    process.exit(0);
  }
  blocks += 1;
  writeBlocks(file, blocks);
  process.stderr.write(
    `Report check ${blocks}/${MAX_BLOCKS} failed (${agent}):\n` + problems.map((p) => `- ${p}`).join('\n') +
      '\n\nFix the report and finish again. Never invent evidence: if you cannot cite a path:line or a command you ran, ' +
      'use "Not verifiable" (plan-verifier) or drop the finding (architecture-reviewer).\n',
  );
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
