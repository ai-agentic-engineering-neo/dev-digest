#!/usr/bin/env node
// PreToolUse guard for project subagents (wired in each agent's frontmatter `hooks:`).
// Usage: node agent-guard.mjs <mode>   — reads the hook JSON from stdin.
//   readonly-bash  allowlist: read-only git/inspection commands, typecheck/test/lint, depcruise, drift check
//   test-bash      denylist: no file mutation, git history changes, installs, gh, destructive docker
//   write-tests    Edit/Write only to test files, test helpers and fixtures
//   write-docs     Edit/Write only to Markdown docs (not INSIGHTS/AGENTS/CLAUDE, not .claude/**)
// Exit 0 = allow, exit 2 = block (stderr is shown to the agent).
// A backstop, not a sandbox: the agent prompt carries the same rules.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const mode = process.argv[2];
let input;
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {
  block('agent-guard: could not parse hook input');
}
const toolInput = input.tool_input ?? {};
const root = path.resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());

function block(msg) {
  process.stderr.write(`${msg}\n`);
  process.exit(2);
}

// ---------- shell parsing (quote-aware) ----------
// Returns { segments: string[][], problems: string[] }. Segments are split on unquoted && || | ;
function parseShell(cmd) {
  const problems = [];
  // harmless stderr/null redirections
  const src = cmd.replace(/(^|\s)(2>&1|2>\/dev\/null|>\/dev\/null|&>\/dev\/null)(?=\s|$)/g, ' ');
  const segments = [];
  let words = [];
  let word = '';
  let hasWord = false;
  let quote = null;
  const pushWord = () => {
    if (hasWord) words.push(word);
    word = '';
    hasWord = false;
  };
  const pushSeg = () => {
    pushWord();
    if (words.length) segments.push(words);
    words = [];
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const n = src[i + 1];
    if (quote === "'") {
      if (c === "'") quote = null;
      else word += c;
      continue;
    }
    if (c === '`') problems.push('command substitution (`)');
    if (c === '$' && n === '(') problems.push('command substitution $( )');
    if (quote === '"') {
      if (c === '"') quote = null;
      else if (c === '\\' && n !== undefined) { word += n; i++; }
      else word += c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; hasWord = true; continue; }
    if (c === '\\' && n !== undefined) { word += n; hasWord = true; i++; continue; }
    if (c === '\n') { pushSeg(); continue; }
    if (c === '&' && n === '&') { pushSeg(); i++; continue; }
    if (c === '|' && n === '|') { pushSeg(); i++; continue; }
    if (c === '|' || c === ';') { pushSeg(); continue; }
    if (c === '&') { problems.push('background/& operator'); continue; }
    if (c === '>' || c === '<') { problems.push(`redirection (${c})`); continue; }
    if (c === '(' || c === ')') { problems.push('subshell ( )'); continue; }
    if (/\s/.test(c)) { pushWord(); continue; }
    word += c;
    hasWord = true;
  }
  if (quote) problems.push('unbalanced quotes');
  pushSeg();
  return { segments, problems };
}

// strip leading VAR=value assignments
function stripEnv(words) {
  let i = 0;
  while (i < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[i])) i++;
  return words.slice(i);
}

// ---------- readonly-bash ----------
const READ_GIT = new Set(['diff', 'log', 'show', 'status', 'merge-base', 'rev-parse', 'ls-files', 'blame', 'grep', 'shortlog', 'branch', 'cat-file']);
const FILTERS = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'egrep', 'rg', 'sort', 'uniq', 'cut', 'tr', 'diff', 'cd', 'pwd', 'echo', 'test', 'true', 'basename', 'dirname', 'find', 'file', 'stat', 'jq']);

function readonlySegment(w) {
  const [cmd, ...args] = w;
  const has = (re) => args.some((a) => re.test(a));
  if (cmd === 'git') {
    if (has(/^-c$/) || has(/^--(output|ext-diff|exec)/)) return 'git option that can write or run programs';
    const sub = args.find((a) => !a.startsWith('-'));
    if (!READ_GIT.has(sub)) return `git ${sub ?? ''} is not read-only`;
    if (sub === 'branch' && has(/^-(d|D|m|M|c|C|f)$|^--(delete|move|copy|force|set-upstream)/)) return 'git branch modification';
    return null;
  }
  if (cmd === './scripts/check-shared-drift.sh' || cmd === 'scripts/check-shared-drift.sh') return null;
  if (cmd === 'pnpm' || cmd === 'npm' || cmd === 'npx') {
    const rest = args.join(' ');
    if (has(/^--fix$/) || has(/^--output-to/) || has(/^(-f|--init)$/) || has(/^-u$|^--update$/)) return 'flag that writes files';
    const ok = [
      /^(run )?(typecheck|test|lint)( |$)/,
      /^(exec )?(vitest run|tsc --noEmit|depcruise)( |$)/,
    ];
    if (ok.some((re) => re.test(rest))) return null;
    return `${cmd} ${rest} is not on the read-only allowlist (typecheck | test | lint | vitest run | tsc --noEmit | depcruise)`;
  }
  if (cmd === 'node' && args[0]?.endsWith('depcruise')) return null;
  if (FILTERS.has(cmd)) {
    if (cmd === 'find' && has(/^-(exec|execdir|ok|okdir|delete|fprint|fprint0|fprintf|fls)$/)) return 'find action that runs or writes';
    if (cmd === 'sort' && has(/^-o|^--output/)) return 'sort -o writes a file';
    if (cmd === 'rg' && has(/^--pre/)) return 'rg --pre runs a program';
    return null;
  }
  return `\`${cmd}\` is not on the read-only allowlist`;
}

// ---------- test-bash ----------
const DENY_CMDS = new Set(['rm', 'rmdir', 'mv', 'cp', 'tee', 'dd', 'truncate', 'chmod', 'chown', 'ln', 'gh', 'curl', 'wget', 'install', 'mkfifo', 'touch']);
const DENY_GIT = new Set(['checkout', 'restore', 'stash', 'reset', 'clean', 'commit', 'push', 'pull', 'fetch', 'rebase', 'merge', 'switch', 'tag', 'am', 'apply', 'cherry-pick', 'revert', 'rm', 'mv', 'add', 'config', 'worktree', 'update-ref', 'gc']);

function testSegment(w) {
  const [cmd, ...args] = w;
  const has = (re) => args.some((a) => re.test(a));
  if (DENY_CMDS.has(cmd)) return `\`${cmd}\` is not allowed for test-writer (use Edit/Write on test files)`;
  if ((cmd === 'sed' || cmd === 'perl') && has(/^-[a-zA-Z]*i/)) return `${cmd} -i edits files in place`;
  if (cmd === 'git') {
    const sub = args.find((a) => !a.startsWith('-'));
    if (DENY_GIT.has(sub)) return `git ${sub} changes history or the working tree`;
    if (has(/^--output/)) return 'git --output writes a file';
    if (sub === 'branch' && has(/^-(d|D|m|M|f)$/)) return 'git branch modification';
  }
  if (cmd === 'docker' && (has(/^(rm|rmi|kill|stop|prune|volume|system)$/) || (args.includes('compose') && has(/^(down|rm|kill|stop)$/))))
    return 'destructive docker command';
  if (cmd === 'pnpm' || cmd === 'npm' || cmd === 'yarn' || cmd === 'npx') {
    const sub = args[0];
    if (['add', 'remove', 'rm', 'uninstall', 'un', 'update', 'up', 'upgrade', 'publish', 'link', 'dlx', 'create', 'init'].includes(sub)) return `${cmd} ${sub} changes dependencies`;
    if ((sub === 'install' || sub === 'i') && args.slice(1).some((a) => !a.startsWith('-'))) return `${cmd} install <pkg> adds a dependency`;
    if (sub === 'db:generate' || sub === 'db:migrate' || (sub === 'run' && /^db:/.test(args[1] ?? ''))) return 'database schema commands are not for test-writer';
  }
  return null;
}

// ---------- path guards ----------
function relPath(p) {
  if (!p) block('agent-guard: no file_path in tool input');
  const abs = path.resolve(root, p);
  const rel = path.relative(root, abs).split(path.sep).join('/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) block(`agent-guard: ${p} is outside the project`);
  return rel;
}
const ALWAYS_PROTECTED = [/(^|\/)node_modules\//, /^server\/clones\//, /^\.claude\//, /^server\/src\/db\/migrations\//, /(^|\/)\.env/, /(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/];

function checkPath(rel, allowed, label) {
  const hit = ALWAYS_PROTECTED.find((re) => re.test(rel));
  if (hit) block(`agent-guard: ${rel} is a protected path`);
  if (!allowed(rel)) block(`agent-guard: ${label} may not write ${rel}`);
  process.exit(0);
}

// ---------- dispatch ----------
switch (mode) {
  case 'readonly-bash':
  case 'test-bash': {
    const cmd = String(toolInput.command ?? '');
    const { segments, problems } = parseShell(cmd);
    if (mode === 'readonly-bash' && problems.length) block(`agent-guard (read-only): ${[...new Set(problems)].join(', ')} not allowed`);
    if (mode === 'test-bash') {
      const bad = problems.filter((p) => p !== 'subshell ( )' && p !== 'background/& operator');
      if (bad.length) block(`agent-guard (test-writer): ${[...new Set(bad)].join(', ')} not allowed — write files with Edit/Write`);
    }
    const check = mode === 'readonly-bash' ? readonlySegment : testSegment;
    for (const seg of segments) {
      const words = stripEnv(seg);
      if (!words.length) continue;
      const why = check(words);
      if (why) block(`agent-guard (${mode}): ${why}. Command: ${cmd}`);
    }
    process.exit(0);
  }
  case 'write-tests':
    checkPath(
      relPath(toolInput.file_path ?? toolInput.notebook_path),
      (rel) =>
        /\.test\.(ts|tsx|mts|js|mjs)$/.test(rel) ||
        /(^|\/)test\/(helpers|fixtures)\//.test(rel) ||
        /(^|\/)__fixtures__\//.test(rel),
      'test-writer',
    );
    break;
  case 'write-docs':
    checkPath(
      relPath(toolInput.file_path ?? toolInput.notebook_path),
      (rel) =>
        rel.endsWith('.md') &&
        !/(^|\/)(INSIGHTS|AGENTS|CLAUDE)\.md$/.test(rel) &&
        !/^docs\/agent-prompts\//.test(rel),
      'doc-writer',
    );
    break;
  default:
    block(`agent-guard: unknown mode "${mode}"`);
}
