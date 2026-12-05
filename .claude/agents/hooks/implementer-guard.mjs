#!/usr/bin/env node
// PreToolUse hook for the `implementer` subagent (wired in .claude/agents/implementer.md frontmatter).
// Hard limits that must not depend on the prompt: no commits/pushes/PRs, no destructive git or Docker
// commands, no changes to the dev DB, no hand-edited migrations, no edits to agent/skill config,
// instructions or secrets, installs only inside a package. Exit 2 + stderr blocks the call and tells the agent why.
//
// Best-effort guard for an honest agent, not a sandbox: it matches command text after removing quotes.
// The project-wide pr-self-review hook (.claude/settings.json) still runs as well.
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const PACKAGES = ['server', 'client', 'reviewer-core', 'e2e', 'mcp'];

/** Strip quotes and backslashes so `git "push"` matches like `git push`. */
export function normalize(cmd) {
  return String(cmd ?? '').replace(/["'`\\]/g, '');
}

// Every global option before the subcommand: `-C <dir>`, `-c <k=v>` and any other flag (`-P`, `-p`, `--git-dir=…`),
// so `git -P push` is still seen as push.
const GIT_PREFIX = String.raw`\bgit\b(?:\s+(?:-[Cc]\s+\S+|-\S+))*\s+`;
const BASH_RULES = [
  [new RegExp(GIT_PREFIX + String.raw`(commit|push|reset|checkout|switch|stash|rebase|merge|cherry-pick|revert|clean|tag|am|restore|worktree|update-ref|filter-branch)\b`),
    (m) => `git ${m[1]} is the user's call; leave git state as it is and list the change in your report`],
  [new RegExp(GIT_PREFIX + String.raw`branch\s+(?:\S+\s+)*-[dDmMcC]\b`), () => 'deleting, renaming or copying branches is not allowed'],
  [/\bgh\b(?!\s+(?:pr|issue)\s+(?:view|list|diff|checks)\b)/, () => 'gh is limited to `gh pr|issue view/list/diff/checks`; PRs are opened by the user after /pr-self-review'],
  [/\bdocker(?:\s+compose|-compose)?\b[^;&|\n]*\b(down|rm|stop|kill|prune)\b/, (m) => `docker ${m[1]} would stop or delete the dev stack; never run it (\`down -v\` wipes the dev DB)`],
  [/\bdocker\s+volume\b/, () => 'docker volume commands are not allowed (the dev DB lives in a volume)'],
  [/\b(?:pnpm|npm|yarn)\s+(?:run\s+)?db:(migrate|seed|push|drop|reset)\b/, (m) => `db:${m[1]} changes the dev DB; list it as a follow-up for the user instead`],
  [/\bdrizzle-kit\s+(migrate|push|drop)\b/, (m) => `drizzle-kit ${m[1]} changes the DB; only \`pnpm db:generate\` is allowed`],
  [/\brm\s+(?:-\S*[rR]\S*|--recursive)\b/, () => 'recursive rm is not allowed; delete planned files one by one'],
  [/\bsudo\b/, () => 'sudo is not allowed'],
  // `git config core.hooksPath …` or an alias would run code as the user after the agent is gone; reading is fine.
  [new RegExp(GIT_PREFIX + String.raw`config\b(?!\s+(?:--get|--get-all|--get-regexp|--list|-l)\b)`), () => 'git config writes are not allowed (core.hooksPath, aliases and pagers run code); reading with --get/--list is fine'],
  [/\b(?:cd|pushd)\s+(?:\S*\/)?\.(?:claude|git)(?![\w.-])/i, () => 'working inside .claude/ or .git/ is not allowed'],
  // An alias hides the real subcommand (`git -c alias.p=push p`).
  [/\bgit\b[^;&|\n]*\s(?:-c\s*|--config-env[=\s])alias\./i, () => 'git aliases defined on the command line are not allowed; run the subcommand itself'],
];

export const INSTALL = /\b(?:pnpm|npm|yarn)\s+(add|install|i|remove|rm|uninstall|update|up)\b/;
const CD_INTO_PACKAGE = new RegExp(String.raw`\bcd\s+(?:\S*/)?(?:${PACKAGES.join('|')})/?(?:\s|$)[^;|\n]*?(?:&&|;)\s*(?:pnpm|npm|yarn)\b`);
const PKG_FLAG = new RegExp(String.raw`(?:--dir|--prefix|-C)\s+(?:\S*/)?(?:${PACKAGES.join('|')})\b`);

// Any output redirection (`>`, `>>`, `2>`, `&>`) except to /dev/null or a whole-token fd duplication (`>&2`, `2>&1`);
// `>&2x` writes the file `2x`.
const REDIRECT = String.raw`(?:^|[^<>])(?:\d*|&)(?:>>|>(?!>))(?!\s*\/dev\/null\b|&(?:\d+|-)(?=$|[\s;|&)]))`;
export const WRITE_OPS = new RegExp(REDIRECT + String.raw`|\btee\b|\bmv\b|\bcp\b|\brm\b|\bsed\s+-i|\btruncate\b|\bln\b|\bdd\b|\bpython3?\b|\bperl\b|\bnode\s+(-e|--eval|-p|--print)\b`);
// Deny-lists match case-insensitively: on the default macOS filesystem `.Claude/` or `Server/.ENV` is the same file.
// `.claude`/`.git` also match without a trailing slash, so `ln -s .claude cfg` counts as a write to them.
const PROTECTED_IN_BASH = /(server\/src\/db\/migrations\/|(^|[\s/=])\.(claude|git)(?![\w.-])|(^|[\s/])\.env\b|CLAUDE\.md|INSIGHTS\.md)/i;
// A deny-list of readers is best effort: any program that prints a file can leak .env (see README "Known limits").
const ENV_READ = /\b(cat|head|tail|less|more|grep|rg|ag|sed|awk|nl|base64|xxd|od|hexdump|strings|cut|sort|uniq|diff|cmp|source|\.)\b[^;&|\n]*(^|[\s/])\.env(?!\.example)\b/i;

function inPackageDir(cwd, projectDir) {
  if (!cwd || !projectDir) return false;
  const rel = relative(projectDir, cwd);
  return PACKAGES.some((p) => rel === p || rel.startsWith(p + sep));
}

/** @returns {string|null} reason to block, or null to allow */
export function checkBash(command, { cwd, projectDir } = {}) {
  const cmd = normalize(command);
  for (const [re, why] of BASH_RULES) {
    const m = cmd.match(re);
    if (m) return why(m);
  }
  if (INSTALL.test(cmd) && !CD_INTO_PACKAGE.test(cmd) && !PKG_FLAG.test(cmd) && !inPackageDir(cwd, projectDir)) {
    return 'install dependencies inside a package (`cd server && pnpm add …`), never from the repo root';
  }
  if (WRITE_OPS.test(cmd) && PROTECTED_IN_BASH.test(cmd)) {
    return 'this command writes to a protected path (migrations, .claude/, .git/, .env, CLAUDE.md, INSIGHTS.md)';
  }
  if (ENV_READ.test(cmd)) return '.env files hold secrets; do not read them (use .env.example for variable names)';
  return null;
}

/**
 * Real path of `abs` relative to the real project dir: symlinks in the part of the path that exists are resolved
 * (so `cfg/x.md` with `cfg -> .claude` is `.claude/x.md`), and on a case-insensitive filesystem existing folders get
 * their on-disk case. null when it resolves outside the project or through a dangling symlink; undefined when the
 * project dir itself cannot be resolved (callers fall back to the lexical path).
 */
function realRelative(abs, projectDir) {
  let root;
  try {
    root = realpathSync.native(projectDir);
  } catch {
    return undefined;
  }
  let head = abs;
  const tail = [];
  for (;;) {
    try {
      lstatSync(head);
      break;
    } catch {
      const up = dirname(head);
      if (up === head) return undefined;
      tail.unshift(basename(head));
      head = up;
    }
  }
  let real;
  try {
    real = join(realpathSync.native(head), ...tail);
  } catch {
    return null; // dangling symlink
  }
  const rel = relative(root, real);
  return rel.startsWith('..') || isAbsolute(rel) ? null : rel;
}

/** Repo-relative POSIX path with symlinks resolved, or null when the path (or its target) is outside the project. */
export function toRepoPath(filePath, projectDir) {
  if (!filePath) return null;
  const abs = isAbsolute(filePath) ? filePath : resolve(projectDir, filePath);
  const rel = relative(projectDir, abs);
  if (rel.startsWith('..') || isAbsolute(rel)) return null;
  const real = realRelative(abs, projectDir);
  if (real === null) return null;
  return (real ?? rel).split(sep).join('/');
}

const ENV_FILE = /(^|\/)\.env(?!\.example$)(\.[^/]*)?$/i;
const PROTECTED_FILES = [
  [/^server\/src\/db\/migrations\//i, 'migrations are generated: edit the Drizzle schema and run `cd server && pnpm db:generate`'],
  [/^\.claude\//i, 'agent, skill and settings files are out of scope for the implementer'],
  [/^\.git\//i, '.git/ is not editable'],
  [ENV_FILE, '.env files hold secrets and are not edited by agents'],
  [/(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/i, 'lockfiles are written by the package manager, not by hand'],
  [/(^|\/)INSIGHTS\.md$/i, 'return insights under "INSIGHTS candidates"; the main session records them via /engineering-insights'],
  [/(^|\/)CLAUDE\.md$/i, 'CLAUDE.md files are instructions; propose changes in your report instead'],
];

/** @returns {string|null} reason to block, or null to allow */
export function checkFile(toolName, filePath, projectDir) {
  const rel = toRepoPath(filePath, projectDir);
  if (rel === null) return `${filePath} is outside the repository`;
  if (toolName === 'Read') {
    return ENV_FILE.test(rel) ? '.env files hold secrets; read .env.example for variable names' : null;
  }
  for (const [re, why] of PROTECTED_FILES) if (re.test(rel)) return `${rel}: ${why}`;
  return null;
}

/**
 * Grep reads file contents like Read does: refuse a search pointed at a .env file (path or glob) or outside the repo.
 * Best effort: a plain directory search relies on Grep skipping hidden and git-ignored files such as `.env`.
 * @returns {string|null} reason to block, or null to allow
 */
export function checkGrep(toolInput, projectDir) {
  const { path, glob } = toolInput ?? {};
  if (path) {
    const rel = toRepoPath(path, projectDir);
    if (rel === null) return `${path} is outside the repository`;
    if (ENV_FILE.test(rel)) return '.env files hold secrets; search .env.example for variable names';
  }
  if (glob && /\.env/i.test(glob) && !/^(\*\*\/)?\.env\.example$/i.test(glob)) {
    return 'searching .env files is not allowed (they hold secrets); search .env.example instead';
  }
  return null;
}

export function check(input, projectDir) {
  const tool = input.tool_name;
  const ti = input.tool_input ?? {};
  if (tool === 'Bash') return checkBash(ti.command, { cwd: input.cwd, projectDir });
  if (tool === 'Grep') return checkGrep(ti, projectDir);
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Read'].includes(tool)) {
    return checkFile(tool, ti.file_path ?? ti.notebook_path, projectDir);
  }
  return null;
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.stderr.write('implementer-guard: could not parse hook input; blocking.\n');
    process.exit(2);
  }
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const reason = check(input, projectDir);
  if (!reason) process.exit(0);
  process.stderr.write(`Blocked by implementer-guard: ${reason}.\nIf the plan cannot be done without this, stop and report it under "Not done / blockers".\n`);
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
