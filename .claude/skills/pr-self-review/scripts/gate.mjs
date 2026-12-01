#!/usr/bin/env node
/**
 * Claude Code hook for pr-self-review (wired in .claude/settings.json, matcher "Bash").
 *
 *   PreToolUse  — before `gh pr create|ready|merge` or `git push`: judge HEAD by content
 *                 (evaluate.mjs): deterministic checks run now, reviewer findings and coverage come
 *                 from the cache. Enforce mode blocks (exit 2, reason on stderr goes back to
 *                 Claude); shadow mode only warns; off does nothing.
 *   PostToolUse — after a `git push`: publish the verdict as a GitHub commit status (post-status.mjs),
 *                 so branch protection can block the merge button too.
 *
 * Reads the hook payload (JSON) on stdin. Any other command exits 0 at once. Never throws: a broken
 * gate must not wedge every Bash call, so internal errors allow the command and print a warning.
 */
import { readFileSync } from 'node:fs';
import { guardedAction, loadConfig, movesHead, repoRoot } from './lib.mjs';
import { evaluate } from './evaluate.mjs';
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
  const event = input.hook_event_name ?? 'PreToolUse';

  if (event === 'PostToolUse') {
    if (action === 'push' && config.githubStatus?.enabled) {
      const r = postStatus(root, { quiet: true });
      if (r.message) console.log(JSON.stringify({ systemMessage: `pr-self-review: ${r.message}` }));
    }
    process.exit(0);
  }

  const d = movesHead(command)
    ? { allow: false, reason: 'this command also moves HEAD, and the gate can only judge the HEAD that exists now. Run the commit/merge/rebase first, then this command on its own.' }
    : evaluate(root, action, config);
  if (d.allow) {
    if (d.warning) console.log(JSON.stringify({ systemMessage: `pr-self-review: ${d.warning}` }));
    process.exit(0);
  }

  const msg = `pr-self-review gate: \`${command.trim().slice(0, 80)}\` — ${d.reason}\nIf a review is needed, ask the user to run /pr-self-review (the skill is user-invoked only).`;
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
