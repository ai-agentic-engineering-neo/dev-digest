#!/usr/bin/env node
// PreToolUse hook for the `test-writer` subagent (wired in .claude/agents/test-writer.md frontmatter).
// On top of implementer-guard's hard limits:
//   - Write/Edit only test files (lib/test-paths.mjs TEST_GLOBS, decision D1);
//   - Edit/MultiEdit (never Write) on production source is allowed only to plant a deliberate mutant: the first
//     edit of a file snapshots it, and the stop check restores it (D2 = B). Without an agent_id this is refused;
//   - no installs anywhere, no Bash writes (except >/dev/null), no snapshot updates (vitest -u), no e2e:hermetic.
// Best-effort guard for an honest agent, not a sandbox.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { checkBash, checkFile, checkGrep, normalize, toRepoPath, INSTALL, WRITE_OPS } from './implementer-guard.mjs';
import { isMutablePath, isTestPath } from './lib/test-paths.mjs';
import { takeSnapshot } from './lib/snapshots.mjs';

const WRITE_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];
const SNAPSHOT_UPDATE = /\bvitest\b[^;&|\n]*\s(?:-u|--update)\b/;
const E2E = /\be2e:hermetic\b|\bcd\s+(?:\S*\/)?e2e\b[^;|\n]*&&\s*npm\s+(?:test|run\s+e2e)/;

/** @returns {string|null} reason to block, or null to allow */
export function checkTestWriterBash(command, ctx) {
  const base = checkBash(command, ctx);
  if (base) return base;
  const cmd = normalize(command);
  if (INSTALL.test(cmd)) return 'the test-writer adds no dependencies; list a missing one under "Not covered"';
  if (WRITE_OPS.test(cmd)) return 'write files with the Write/Edit tools only (test paths), not through Bash';
  if (SNAPSHOT_UPDATE.test(cmd)) return 'updating snapshots (vitest -u) rewrites expectations from current output; assert explicitly instead';
  if (E2E.test(cmd)) return 'browser e2e needs the full stack and can break a running dev web (e2e/INSIGHTS.md); list it under "Not covered"';
  return null;
}

/**
 * @returns {{ block: string|null, snapshot?: string }} reason to block, or the repo path to snapshot before the edit
 */
export function checkTestWriterFile(toolName, filePath, projectDir, agentId) {
  const base = checkFile(toolName, filePath, projectDir);
  if (base) return { block: base };
  if (!WRITE_TOOLS.includes(toolName)) return { block: null };
  const rel = toRepoPath(filePath, projectDir);
  if (isTestPath(rel)) return { block: null };
  if (isMutablePath(rel) && (toolName === 'Edit' || toolName === 'MultiEdit')) {
    if (!agentId) return { block: `${rel}: mutant edits need an agent_id for the restore snapshot; report a "kill target" instead` };
    return { block: null, snapshot: rel };
  }
  return { block: `${rel}: the test-writer writes only test files (${toolName === 'Write' ? 'Write is never allowed on production code' : 'not a test or src path'})` };
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.stderr.write('test-writer-guard: could not parse hook input; blocking.\n');
    process.exit(2);
  }
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const ti = input.tool_input ?? {};
  let reason = null;
  if (input.tool_name === 'Bash') {
    reason = checkTestWriterBash(ti.command, { cwd: input.cwd, projectDir });
  } else if (input.tool_name === 'Grep') {
    reason = checkGrep(ti, projectDir);
  } else if ([...WRITE_TOOLS, 'Read'].includes(input.tool_name)) {
    const r = checkTestWriterFile(input.tool_name, ti.file_path ?? ti.notebook_path, projectDir, input.agent_id);
    reason = r.block;
    if (!reason && r.snapshot) {
      try {
        takeSnapshot(projectDir, r.snapshot, input.agent_id);
      } catch (e) {
        reason = `${r.snapshot}: could not snapshot before the mutant edit (${e.message})`;
      }
    }
  }
  if (!reason) process.exit(0);
  process.stderr.write(`Blocked by test-writer-guard: ${reason}.\n`);
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
