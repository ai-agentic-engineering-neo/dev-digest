#!/usr/bin/env node
// Claude Code hook entry point (configured in .claude/settings.json).
//
// PreToolUse  Bash:  opening, readying or merging a PR (`gh pr create|merge|ready`, `gh api …/pulls`, GraphQL
//                    createPullRequest/mergePullRequest) → allowed only with a fresh, full, PASS review.
//                    Running waive.mjs, posting the pr-self-review status, writing gate state → refused.
// PreToolUse  Write/Edit: writing result.json, waivers.json, cache/ or the rendered report/summary → refused
//                    (reviewer subagents may only write their own run/ outputs).
// PostToolUse Bash:  after `git push` / `gh pr create` → post the commit status and refresh the PR summary.
//
// This is a BEST-EFFORT guard for an honest workflow: it matches command text (after removing quotes and
// backslashes), so it stops the normal ways of doing these things, not a determined adversary (e.g. a scratch
// script that imports the skill's modules). Exit 2 + stderr = block the tool call and tell Claude why.
// Errors on anything gate-related fail closed.
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Remove quoting so `pr-self-"review"` or `w\aive.mjs` match like the plain text; collapse `//`, `/./`, `x/../`. */
export function normalize(cmd) {
  return collapsePath(String(cmd ?? '').replace(/["'`\\]/g, ''));
}

/** `a//b/./c/../d` → `a/b/d`, without touching the file system (works inside command strings too). */
export function collapsePath(s) {
  let out = s.replace(/\/{2,}/g, '/').replace(/\/(\.\/)+/g, '/');
  let prev;
  do {
    prev = out;
    out = out.replace(/\/(?!\.\.\/)[^/\s]+\/\.\.\//g, '/');
  } while (out !== prev);
  return out;
}

// `gh pr [flags] create|merge|ready`, REST pulls create/merge, GraphQL mutations.
const GATED = [
  // The subcommand is the first word after `gh pr`, optionally after -R/--repo; words inside --body etc. don't count.
  [/\bgh\s+pr\s+(?:(?:-R|--repo)(?:\s+|=)\S+\s+)*(create|merge|ready)\b/, (m) => `gh pr ${m[1]}`],
  [/\bgh\s+api\b[^;&|\n]*\/pulls\/\d+\/merge\b/, () => 'gh api …/pulls/N/merge'],
  [/\bgh\s+api\b(?=[^;&|\n]*(-X|--method)\s*(POST|PUT))[^;&|\n]*\/pulls\b/, () => 'gh api POST …/pulls'],
  [/\bgh\s+api\s+graphql\b[^\n]*\b(createPullRequest|mergePullRequest|markPullRequestReadyForReview|enablePullRequestAutoMerge)\b/, (m) => `gh api graphql ${m[1]}`],
];
export function gatedAction(normCmd) {
  for (const [re, label] of GATED) {
    const m = normCmd.match(re);
    if (m) return label(m);
  }
  return null;
}

// Case-insensitive throughout: macOS file systems usually are, so Waive.mjs runs waive.mjs.
const WAIVE = /\bnode\b[^;&|\n]*waive\.mjs|(^|[;&|]\s*)[^\s;&|]*waive\.mjs/i;
const STATUS_FORGE = /\bgh\s+api\b[\s\S]*\bstatuses\b/i;
const STATE_REF = /pr-self-review\/(result\.json|waivers\.json|cache\b|report\.md|pr-summary\.md)/i;
const WRITE_OPS = /(^|[^<])>|<<|\btee\b|\bmv\b|\bcp\b|\brm\b|\bsed\s+-i|\bnode\s+(-e|--eval|-p|--print)\b|\bpython3?\b|\bperl\b|\bruby\b|\btruncate\b|\bln\b|\bdd\b/;
const PUSH_OR_CREATE = /\bgit\s+push\b|\bgh\s+pr\s+(?:(?:-R|--repo)(?:\s+|=)\S+\s+)*create\b/;
const PROTECTED_FILES = /\/pr-self-review\/(result\.json|waivers\.json|report\.md|pr-summary\.md|cache\/)/i;
const EDIT_TOOLS = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'];

const HOW_TO_FIX =
  'Run /pr-self-review (full mode) and retry. If a CRITICAL is a false positive, only the user can waive it from ' +
  'their terminal: node .claude/skills/pr-self-review/scripts/waive.mjs <finding-id> "<reason>"';

/**
 * Decision without side effects. `deps.freshness()` → { ok, reasons }; `deps.isStatePath(p)` → bool.
 * Both are only called when needed, after every check that needs no git has run.
 * Returns { action: 'allow' | 'deny' | 'publish', message? }.
 */
export function decide(input, deps) {
  const event = input.hook_event_name;
  const tool = input.tool_name;
  const ti = input.tool_input ?? {};

  if (event === 'PreToolUse' && tool === 'Bash') {
    const cmd = normalize(ti.command);
    if (WAIVE.test(cmd))
      return { action: 'deny', message: 'pr-self-review: waivers are granted by the user only. Ask the user to run waive.mjs themselves (terminal or `! node …`).' };
    if (STATUS_FORGE.test(cmd) && /pr-self-review/i.test(cmd))
      return { action: 'deny', message: 'pr-self-review: the commit status is posted only by gate.mjs from a real review result.' };
    if (STATE_REF.test(cmd) && WRITE_OPS.test(cmd))
      return { action: 'deny', message: 'pr-self-review: review state (result, waivers, cache) is written only by the skill scripts.' };
    const action = gatedAction(cmd);
    if (action) {
      const f = deps.freshness();
      if (f.ok) return { action: 'allow' };
      return { action: 'deny', message: `pr-self-review gate: \`${action}\` is blocked.\n${f.reasons.map((r) => `  - ${r}`).join('\n')}\n${HOW_TO_FIX}` };
    }
    return { action: 'allow' };
  }

  if (event === 'PreToolUse' && EDIT_TOOLS.includes(tool)) {
    const p = editPath(ti);
    if (PROTECTED_FILES.test(p) && deps.isStatePath(p))
      return { action: 'deny', message: 'pr-self-review: review state is written only by the skill scripts; subagents write only their run/ output file.' };
    return { action: 'allow' };
  }

  if (event === 'PostToolUse' && tool === 'Bash' && PUSH_OR_CREATE.test(normalize(ti.command))) return { action: 'publish' };
  return { action: 'allow' };
}

/** Would an internal error on this input be dangerous to let through? */
export function mustFailClosed(input) {
  if (input.hook_event_name !== 'PreToolUse') return false;
  const ti = input.tool_input ?? {};
  if (input.tool_name === 'Bash') return Boolean(gatedAction(normalize(ti.command)));
  if (EDIT_TOOLS.includes(input.tool_name)) return PROTECTED_FILES.test(editPath(ti));
  return false;
}

/** The edited path, normalised (`..`, `//`, `./`, backslashes) so tricks like `run/../waivers.json` still match. */
export function editPath(ti) {
  return collapsePath(String(ti.file_path ?? ti.notebook_path ?? '').replace(/\\/g, '/'));
}

function deny(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

async function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.exit(0);
  }
  const cmd = normalize(input.tool_input?.command);
  const filePath = String(input.tool_input?.file_path ?? input.tool_input?.notebook_path ?? '');
  // Fast path: nothing here concerns us → no imports, no git calls.
  const relevant = gatedAction(cmd) || WAIVE.test(cmd) || /statuses|pr-self-review/i.test(cmd) || PUSH_OR_CREATE.test(cmd) || /pr-self-review/i.test(filePath);
  if (!relevant) process.exit(0);

  let ctx = null;
  const context = async () => {
    if (ctx) return ctx;
    const { repoRoot, stateDirFor } = await import('./lib/git.mjs');
    const { paths, readJson, loadRouting } = await import('./lib/state.mjs');
    const { freshness } = await import('./lib/core.mjs');
    const root = repoRoot(input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd());
    const stateDir = stateDirFor(root);
    ctx = { root, stateDir, P: paths(stateDir), readJson, loadRouting, freshness };
    return ctx;
  };

  try {
    // Pre-resolve context only when a decision may need it; checks that need no git run first inside decide().
    const needsCtx = mustFailClosed(input) || (input.hook_event_name === 'PostToolUse' && PUSH_OR_CREATE.test(cmd));
    const c = needsCtx ? await context() : null;
    const decision = decide(input, {
      freshness: () => c.freshness(c.root, c.loadRouting(), { result: c.readJson(c.P.result) }),
      // Case-insensitive: macOS file systems usually are.
      isStatePath: (p) => resolve(c.root, p).toLowerCase().startsWith((c.stateDir + sep).toLowerCase()),
    });

    if (decision.action === 'deny') deny(decision.message);
    if (decision.action === 'publish') {
      const { publish } = await import('./gate.mjs');
      const lines = [];
      publish(c.root, c.P, c.loadRouting(), { log: (l) => lines.push(l) });
      const kind = /\bgit\s+push\b/.test(cmd) ? 'git push' : 'gh pr create';
      try {
        // Never log the command itself: push URLs can carry tokens.
        appendFileSync(c.P.hookLog, `${new Date().toISOString()} after ${kind}\n${lines.map((l) => `  ${l}`).join('\n')}\n`);
      } catch {
        /* state dir may not exist yet */
      }
      if (lines.length) process.stdout.write(`${lines.join('\n')}\n`);
    }
    process.exit(0);
  } catch (err) {
    if (mustFailClosed(input)) deny(`pr-self-review gate failed closed: ${err.message}\n${HOW_TO_FIX}`);
    process.exit(0);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
