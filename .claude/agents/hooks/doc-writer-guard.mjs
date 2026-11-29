#!/usr/bin/env node
// PreToolUse hook for the `doc-writer` subagent (Write/Edit/MultiEdit/NotebookEdit/Read; Bash goes through
// planner-readonly-bash.mjs). The doc-writer may write Markdown only where documentation lives (decision D7):
//   docs/**                          except docs/specs/** and docs/agent-prompts/* other than its README.md
//   {server,client,reviewer-core,e2e}/docs/**
//   **/README.md                     except under .claude/, node_modules/, server/clones/ (imported repos),
//                                    fixtures/, specs/ and design-specs/ (inputs, not docs)
// implementer-guard's protected files (CLAUDE.md, INSIGHTS.md, .env*, .claude/, .git/, migrations) stay blocked.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { matchAny } from '../../skills/pr-self-review/scripts/lib/glob.mjs';
import { checkFile, toRepoPath } from './implementer-guard.mjs';

const WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
export const DOC_GLOBS = ['docs/**/*.md', '{server,client,reviewer-core,e2e}/docs/**/*.md', '**/README.md'];
export const DOC_EXCLUDE = [
  'docs/specs/**',
  '.claude/**',
  '**/node_modules/**',
  'server/clones/**',
  '**/fixtures/**',
  '**/specs/**',
  '**/design-specs/**',
];

export function isDocPath(rel) {
  if (!rel || !matchAny(rel, DOC_GLOBS)) return false;
  // The prompts in docs/agent-prompts/ are product data (canonical copies of DB prompts); only its README is a doc.
  if (rel.startsWith('docs/agent-prompts/') && rel !== 'docs/agent-prompts/README.md') return false;
  return !matchAny(rel, DOC_EXCLUDE);
}

/** @returns {string|null} reason to block, or null to allow */
export function checkDocWriterFile(toolName, filePath, projectDir) {
  const base = checkFile(toolName, filePath, projectDir);
  if (base) return base;
  if (!WRITE_TOOLS.includes(toolName)) return null;
  const rel = toRepoPath(filePath, projectDir);
  if (isDocPath(rel)) return null;
  return `${rel}: the doc-writer writes Markdown only in docs/**, <module>/docs/** and README.md files ` +
    '(not specs, agent prompts, fixtures or imported repos). Propose other edits in your report';
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.stderr.write('doc-writer-guard: could not parse hook input; blocking.\n');
    process.exit(2);
  }
  if (![...WRITE_TOOLS, 'Read'].includes(input.tool_name)) process.exit(0);
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const ti = input.tool_input ?? {};
  const reason = checkDocWriterFile(input.tool_name, ti.file_path ?? ti.notebook_path, projectDir);
  if (!reason) process.exit(0);
  process.stderr.write(`Blocked by doc-writer-guard: ${reason}.\n`);
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
