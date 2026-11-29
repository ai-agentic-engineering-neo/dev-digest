#!/usr/bin/env node
// PreToolUse guard for the planner and implementer agents (wired in .claude/settings.json).
// - Agent calls: those two agents must run in the current working tree, so `isolation` is refused.
// - Bash calls made by `implementer`: git is read-only; gh, dev-DB writes and `docker compose down` are refused.
// It reads command text only. It is not a sandbox: it cannot see what a script runs.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const IN_PLACE = new Set(['planner', 'implementer']);

const GIT_READ = new Set([
  'status', 'diff', 'log', 'show', 'blame', 'grep', 'ls-files', 'ls-tree', 'rev-parse', 'rev-list',
  'cat-file', 'merge-base', 'describe', 'shortlog', 'check-ignore', 'diff-tree',
]);
const BRANCH_READ_FLAGS = new Set(['--show-current', '--list', '-a', '--all', '-r', '--remotes', '-v', '-vv']);
// git global options that take their value as the next word
const GIT_VALUE_OPTS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env']);
const WRAPPERS = new Set(['env', 'command', 'exec', 'nohup', 'nice', 'time', 'timeout', 'xargs', 'sudo', 'then', 'do', 'else', 'if', 'while', '!', '{']);
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash']);

/** Split a command line into simple commands (arrays of words), honouring quotes. */
export function segments(command) {
  const out = [];
  let words = [];
  let word = null;
  let quote = null;
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endSegment = () => {
    endWord();
    if (words.length) out.push(words);
    words = [];
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (quote === '"' && c === '\\' && '"\\$`\n'.includes(command[i + 1] ?? '')) word += command[++i];
      // command substitution still runs inside double quotes
      else if (quote === '"' && (c === '`' || (c === '$' && command[i + 1] === '('))) {
        const rest = command.slice(i + (c === '`' ? 1 : 2));
        const end = rest.search(c === '`' ? /`/ : /\)/);
        out.push(...segments(end < 0 ? rest : rest.slice(0, end)));
        word += c;
      } else word += c;
    } else if (c === "'" || c === '"') {
      quote = c;
      word ??= '';
    } else if (c === '\\') {
      const next = command[++i] ?? '';
      if (next !== '\n') word = (word ?? '') + next;
    } else if (c === ' ' || c === '\t') endWord();
    else if (';&|\n()`'.includes(c)) endSegment();
    else if (c === '<' || c === '>') endWord();
    else word = (word ?? '') + c;
  }
  endSegment();
  return out;
}

/** Index of the program word: skips assignments and wrappers such as `env X=1` or `timeout 60`. */
function programIndex(words) {
  let wrapped = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) continue;
    if (WRAPPERS.has(basename(w))) {
      wrapped = true;
      continue;
    }
    if (wrapped && (w.startsWith('-') || /^\d+(\.\d+)?[smhd]?$/.test(w))) continue;
    return i;
  }
  return -1;
}

function gitVerdict(args) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '--version' || args[i] === '--help') return null;
    i += GIT_VALUE_OPTS.has(args[i]) ? 2 : 1;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (sub === undefined || GIT_READ.has(sub)) return null;
  if (sub === 'branch' && rest.every((a) => BRANCH_READ_FLAGS.has(a))) return null;
  if (sub === 'worktree' && rest[0] === 'list') return null;
  return `git ${sub} is not allowed: the implementer works in the current tree and branch and only reads git state`;
}

/** Reason to refuse an implementer's Bash command, or null. */
export function bashVerdict(command) {
  for (const words of segments(command)) {
    const at = programIndex(words);
    if (at < 0) continue;
    const program = basename(words[at]);
    const args = words.slice(at + 1);
    let reason = null;
    if (program === 'git') reason = gitVerdict(args);
    else if (program === 'gh') reason = 'gh is not allowed for the implementer';
    else if ((program === 'docker' || program === 'docker-compose') &&
      (args.includes('down') || (args.includes('volume') && (args.includes('rm') || args.includes('prune'))))) {
      reason = 'stopping the compose stack or removing volumes is not allowed';
    } else if (words.some((w) => /(^|\/)(db:migrate|db:seed|migrate\.ts|seed\.ts|dev\.sh)$/.test(w)) &&
      ['pnpm', 'npm', 'npx', 'tsx', 'node', 'dev.sh'].includes(program)) {
      reason = 'migrating or seeding the development database is not allowed';
    } else if ((program === 'drizzle-kit' || args.includes('drizzle-kit')) &&
      args.some((a) => a === 'migrate' || a === 'push' || a === 'drop')) {
      reason = 'drizzle-kit may only generate migrations';
    } else if (SHELLS.has(program)) {
      const c = args.findIndex((a) => /^-[a-z]*c$/.test(a));
      if (c >= 0) reason = bashVerdict(args[c + 1] ?? '');
      else if (args.some((a) => basename(a) === 'dev.sh')) reason = 'scripts/dev.sh migrates and seeds the development database';
    } else if (program === 'eval') reason = bashVerdict(args.join(' '));
    if (reason) return reason;
  }
  return null;
}

/** Reason to refuse a PreToolUse call, or null. */
export function verdict(input) {
  const { tool_name: tool, tool_input: args = {}, agent_type: agent } = input;
  if (tool === 'Agent' || tool === 'Task') {
    if (IN_PLACE.has(args.subagent_type) && args.isolation) {
      return `${args.subagent_type} must run in the current working tree and branch: call it without "isolation"`;
    }
    return null;
  }
  if (tool === 'Bash' && agent === 'implementer') return bashVerdict(String(args.command ?? ''));
  return null;
}

if (import.meta.filename === process.argv[1]) {
  try {
    const reason = verdict(JSON.parse(readFileSync(0, 'utf8')));
    if (reason) {
      console.error(`agent-guard: ${reason}.`);
      process.exit(2);
    }
  } catch (error) {
    // Fail closed: an unreadable request is refused.
    console.error(`agent-guard failed: ${error.message}`);
    process.exit(2);
  }
}
