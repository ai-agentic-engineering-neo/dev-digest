#!/usr/bin/env node
/**
 * Claude Code hook for pr-self-review (wired in .claude/settings.json, matcher "Bash").
 *
 *   PreToolUse  — before `gh pr create|ready|merge` or `git push`: allow only if the last
 *                 self-review matches HEAD and passed. Enforce mode blocks (exit 2, reason on
 *                 stderr goes back to Claude); shadow mode only warns; off does nothing.
 *   PostToolUse — after a `git push`: publish the verdict as a GitHub commit status (post-status.mjs),
 *                 so branch protection can block the merge button too.
 *
 * Reads the hook payload (JSON) on stdin. Any other command exits 0 at once. Never throws: a broken
 * gate must not wedge every Bash call, so internal errors allow the command and print a warning.
 */
import { readFileSync } from 'node:fs';
import { guardedAction, gateDecision, headSha, isDirty, loadConfig, readJson, repoRoot, resolveBase, statePaths } from './lib.mjs';
import { postStatus } from './post-status.mjs';

let input = {};
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }
const command = input.tool_input?.command ?? '';
const action = guardedAction(command);
if (!action) process.exit(0);

try {
  const config = loadConfig();
  if (config.mode === 'off') process.exit(0);
  const root = repoRoot(input.cwd || process.cwd());
  const state = readJson(statePaths(root).lastRun);
  const event = input.hook_event_name ?? 'PreToolUse';

  if (event === 'PostToolUse') {
    if (action === 'push' && config.githubStatus?.enabled) {
      const r = postStatus(root, { quiet: true });
      if (r.message) console.log(JSON.stringify({ systemMessage: `pr-self-review: ${r.message}` }));
    }
    process.exit(0);
  }

  const current = { head: headSha(root), base: resolveBase(root, state?.baseRef ?? config.base), dirty: isDirty(root) };
  const d = gateDecision(state, current, action);
  if (d.allow) process.exit(0);

  const msg = `pr-self-review gate: \`${command.trim().slice(0, 80)}\` — ${d.reason}\nAsk the user to run /pr-self-review (the skill is user-invoked only).`;
  if (config.mode === 'shadow') {
    console.log(JSON.stringify({ systemMessage: `${msg}\n(shadow mode: not blocked)` }));
    process.exit(0);
  }
  process.stderr.write(msg + '\n');
  process.exit(2);
} catch (err) {
  console.log(JSON.stringify({ systemMessage: `pr-self-review gate could not evaluate (${err.message}); command allowed.` }));
  process.exit(0);
}
