#!/usr/bin/env node
// PreToolUse guard for the project agents (wired in .claude/settings.json).
// - Agent calls: the agents in IN_PLACE must run in the current working tree, so `isolation` is refused.
// - brainstorm, security-reviewer, architecture-reviewer, plan-verifier: Edit, Write, NotebookEdit and Bash
//   are refused.
// - doc-writer: Edit/Write only on DOC_PATHS (an existing ADR is not overwritten); Bash and NotebookEdit refused.
// - test-writer: Edit/Write/NotebookEdit only on test paths of the project or in a session scratchpad.
// - Bash calls made by `implementer`: git is read-only; gh, dev-DB writes and `docker compose down` are refused.
// - Bash calls made by `test-writer`: the same, plus no dependency changes, no `drizzle-kit`, no baseline or
//   snapshot update, no in-place edits, and no shell writes outside the test paths and the scratchpad.
// Calls without `agent_type` (the main session) are not restricted, apart from the `isolation` rule.
// The Bash checks read command text only: `cd` inside a command is not followed, and what a script or a
// subprocess writes is invisible. This is not a sandbox.
import { lstatSync, readFileSync, readlinkSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';

const IN_PLACE = new Set([
  'planner', 'implementer', 'test-writer', 'doc-writer', 'architecture-reviewer', 'plan-verifier',
  'brainstorm', 'security-reviewer',
]);
const READ_ONLY = new Set(['architecture-reviewer', 'plan-verifier', 'brainstorm', 'security-reviewer']);
const WRITE_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit']);

// Project-relative POSIX paths.
const TEST_PATHS = [
  /^client\/src\/.+\.test\.tsx?$/,
  /^client\/src\/test\/.+\.tsx?$/,
  /^server\/test\/.+\.ts$/,
  /^server\/src\/.+\.test\.ts$/,
  /^reviewer-core\/test\/.+\.ts$/,
  /^reviewer-core\/src\/.+\.test\.ts$/,
  /^e2e\/specs\/\d{2}-[a-z0-9-]+\.flow\.json$/,
];
// Checked before TEST_PATHS: these tests enforce the client architecture boundaries.
const TEST_DENIED = [/^client\/src\/lib\/(architecture|shared-imports)\.test\.ts$/i];
// Refused in the project and in the scratchpad. `node_modules` itself may be created as a link.
const NEVER = [/(^|\/)node_modules\//i, /(^|\/)server\/clones(\/|$)/i];
const DOC_PATHS = [
  /^(README|TESTING)\.md$/,
  /^docs\/adr\/\d{4}-[a-z0-9-]+\.md$/,
  /^(server|client|reviewer-core|e2e)\/README\.md$/,
  /^(server|client|reviewer-core|e2e)\/docs\/[A-Za-z0-9-]+\.md$/,
  /^(server|client|reviewer-core)\/specs\/[A-Za-z0-9-]+\.md$/,
  /^server\/src\/modules\/repo-intel\/README\.md$/,
  /^client\/src\/vendor\/ui\/README\.md$/,
];
// Agent instructions and lessons, wherever they sit.
const DOC_DENIED = [/(^|\/)(CLAUDE|AGENTS|insights)(\.local)?\.md$/i];
const ADR = /^docs\/adr\/[^/]+\.md$/;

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

function gitVerdict(args, who) {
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
  return `git ${sub} is not allowed: the ${who} works in the current tree and branch and only reads git state`;
}

/** Reason to refuse an implementer's Bash command, or null. `who` only names the agent in the message. */
export function bashVerdict(command, who = 'implementer') {
  for (const words of segments(command)) {
    const at = programIndex(words);
    if (at < 0) continue;
    const program = basename(words[at]);
    const args = words.slice(at + 1);
    let reason = null;
    if (program === 'git') reason = gitVerdict(args, who);
    else if (program === 'gh') reason = `gh is not allowed for the ${who}`;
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
      if (c >= 0) reason = bashVerdict(args[c + 1] ?? '', who);
      else if (args.some((a) => basename(a) === 'dev.sh')) reason = 'scripts/dev.sh migrates and seeds the development database';
    } else if (program === 'eval') reason = bashVerdict(args.join(' '), who);
    if (reason) return reason;
  }
  return null;
}

/**
 * Quote-aware split used by the test-writer profile. Each command has its words, the targets of its output
 * redirections and the text fed to its stdin (here-documents). `dynamic` marks a word the shell would still
 * expand, so its real value is unknown here.
 */
function lex(command) {
  const out = [];
  let current = { words: [], redirects: [], stdin: [] };
  let word = null;
  let operator = null;
  let heredocs = [];
  const open = () => (word ??= { text: '', dynamic: false, quoted: false });
  const endWord = () => {
    if (word === null) return;
    if (operator === null) current.words.push(word);
    else if (operator === '<<' || operator === '<<-') {
      heredocs.push({ delimiter: word.text, quoted: word.quoted, tabs: operator === '<<-', owner: current });
    } else if (operator === '<<<') current.stdin.push(word.text);
    else if (operator.includes('>') && !(operator === '>&' && /^(\d+-?|-)$/.test(word.text))) current.redirects.push(word);
    operator = null;
    word = null;
  };
  const endCommand = () => {
    endWord();
    // `> $(cmd)` and a trailing `>` leave a redirection with no readable target.
    if (operator?.includes('>')) current.redirects.push({ text: '', dynamic: true });
    operator = null;
    if (current.words.length || current.redirects.length || current.stdin.length || heredocs.some((h) => h.owner === current)) {
      out.push(current);
    }
    current = { words: [], redirects: [], stdin: [] };
  };
  /** Lex the command substitution starting at `start`; returns the index of its last character. */
  const substitution = (text, start) => {
    const tick = text[start] === '`';
    let i = start + (tick ? 1 : 2);
    const from = i;
    for (let depth = 1; i < text.length; i++) {
      if (text[i] === '\\') i++;
      else if (tick && text[i] === '`') break;
      else if (!tick && text[i] === '(') depth++;
      else if (!tick && text[i] === ')' && --depth === 0) break;
    }
    out.push(...lex(text.slice(from, i)));
    return i;
  };
  const readHeredocs = (newline) => {
    let at = newline + 1;
    for (const { delimiter, quoted, tabs, owner } of heredocs) {
      const body = [];
      let closed = false;
      while (at < command.length) {
        let end = command.indexOf('\n', at);
        if (end < 0) end = command.length;
        const line = command.slice(at, end);
        at = end + 1;
        closed = (tabs ? line.replace(/^\t+/, '') : line) === delimiter;
        if (closed) break;
        body.push(line);
      }
      const text = body.join('\n');
      owner.stdin.push(text);
      // Without its delimiter this may not be a here-document at all (`$((1<<2))`): read the lines as commands.
      if (!closed) out.push(...lex(text));
      if (quoted) continue;
      for (let i = 0; i < text.length; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === '`' || (text[i] === '$' && text[i + 1] === '(')) i = substitution(text, i);
      }
    }
    heredocs = [];
    return at - 1;
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (c === "'") {
      let end = command.indexOf("'", i + 1);
      if (command[i - 1] === '$') {
        // $'…' knows backslash escapes, so \' does not close it.
        for (end = i + 1; end < command.length && command[end] !== "'"; end++) if (command[end] === '\\') end++;
      }
      if (end < 0) end = command.length;
      open().quoted = true;
      word.text += command.slice(i + 1, end);
      i = end;
    } else if (c === '"') {
      open().quoted = true;
      for (i++; i < command.length && command[i] !== '"'; i++) {
        const d = command[i];
        if (d === '\\' && '"\\$`\n'.includes(command[i + 1] ?? '')) {
          if (command[++i] !== '\n') word.text += command[i];
        } else if (d === '`' || (d === '$' && command[i + 1] === '(')) {
          word.dynamic = true;
          word.text += d;
          i = substitution(command, i);
        } else {
          if (d === '$') word.dynamic = true;
          word.text += d;
        }
      }
    } else if (c === '\\') {
      const next = command[++i] ?? '';
      if (next !== '\n') {
        open().quoted = true;
        word.text += next;
      }
    } else if (c === ' ' || c === '\t') endWord();
    else if (c === '#' && word === null) {
      const end = command.indexOf('\n', i);
      i = (end < 0 ? command.length : end) - 1;
    } else if ((c === '<' || c === '>') && command[i + 1] === '(') endCommand(); // process substitution
    else if (c === '<' || c === '>' || (c === '&' && command[i + 1] === '>')) {
      if (word && !word.quoted && /^\d+$/.test(word.text)) word = null; // the fd in `2>`
      else endWord();
      const found = ['&>>', '<<<', '<<-', '&>', '>>', '>|', '>&', '<<', '<>', '<&', '>', '<']
        .find((o) => command.startsWith(o, i));
      operator = found;
      i += found.length - 1;
    } else if (';&|\n()`'.includes(c)) {
      endCommand();
      if (c === '\n' && heredocs.length) i = readHeredocs(i);
    } else {
      if ('$*?[{'.includes(c) || (c === '~' && word === null)) open().dynamic = true;
      open().text += c;
    }
  }
  endCommand();
  return out;
}

/** Targets of the output redirections in a command line, without `/dev/null` and file-descriptor copies. */
export function redirectTargets(command) {
  return lex(command).flatMap((c) => c.redirects.map((r) => r.text)).filter((t) => t !== '/dev/null');
}

/** The path the kernel would reach: follows every symlink, dangling ones too, and applies `..` after them. */
function follow(path) {
  const queue = path.split('/');
  let at = '/';
  let links = 0;
  while (queue.length) {
    const part = queue.shift();
    if (part === '' || part === '.') continue;
    if (part === '..') {
      at = dirname(at);
      continue;
    }
    const next = join(at, part);
    let stat = null;
    try {
      stat = lstatSync(next);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (!stat?.isSymbolicLink()) {
      at = next;
      continue;
    }
    if (++links > 40) throw new Error('too many symbolic links');
    const target = readlinkSync(next);
    if (isAbsolute(target)) at = '/';
    queue.unshift(...target.split('/'));
  }
  return at;
}

const statOf = (path) => {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
};

/**
 * Every place a write to `path` may land: the path as written, the path with `..` removed first (tools differ
 * in this), and the directory entry itself when it is a link. All of them must be allowed.
 */
function destinations(path, cwd) {
  if (!isAbsolute(path) && !isAbsolute(cwd ?? '')) throw new Error('a relative path needs a working directory');
  const lexical = resolve(cwd ?? '/', path);
  const raw = isAbsolute(path) ? path : `${cwd}/${path}`;
  return [...new Set([follow(raw), follow(lexical), join(follow(dirname(lexical)), basename(lexical))])];
}

/** `path` relative to `root`, or null when it is not inside it. */
function inside(root, path) {
  const rel = relative(root, path);
  return rel === '..' || rel.startsWith('../') || isAbsolute(rel) ? null : rel;
}

function testWritable(path, env) {
  if (NEVER.some((re) => re.test(path))) return false;
  const rel = inside(env.projectDir, path);
  // The project rules win, also when the project itself lives in a scratchpad.
  if (rel !== null) return !TEST_DENIED.some((re) => re.test(rel)) && TEST_PATHS.some((re) => re.test(rel));
  if (inside(path, env.projectDir) !== null) return false; // a parent of the project
  const scratch = inside(env.scratchRoot, path);
  return scratch !== null && scratch.split('/').includes('scratchpad');
}

/** Reason why the test-writer may not write to `path`, or null. */
function testPathReason(path, cwd, env) {
  for (const target of destinations(path, cwd)) {
    if (!testWritable(target, env)) {
      return `test-writer may write only test files, test helpers and the session scratchpad, not ${target}`;
    }
    const stat = statOf(target);
    if (stat?.isFile() && stat.nlink > 1) return `${target} is a hard link, so writing it may change another file`;
  }
  return null;
}

/** Reason to refuse an Edit, Write or NotebookEdit by `agent`, or null. */
function pathVerdict(agent, tool, args, cwd, env) {
  const path = tool === 'NotebookEdit' ? args.notebook_path : args.file_path;
  if (typeof path !== 'string' || path === '') return `${agent}: ${tool} without a file path is refused`;
  // Claude Code trims paths and expands `~`; such a path would be checked as one file and written as another.
  if (path !== path.trim() || path.startsWith('~') || path.includes('\0')) {
    return `${agent}: use a plain absolute or relative path, not "${path}"`;
  }
  if (agent === 'test-writer') return testPathReason(path, cwd, env);
  for (const target of destinations(path, cwd)) {
    const rel = inside(env.projectDir, target);
    if (rel === null || DOC_DENIED.some((re) => re.test(rel)) || !DOC_PATHS.some((re) => re.test(rel))) {
      return `doc-writer may write only documentation files, not ${target}`;
    }
    const stat = statOf(target);
    if (stat?.isFile() && stat.nlink > 1) return `${target} is a hard link, so writing it may change another file`;
    if (tool === 'Write' && ADR.test(rel) && stat) {
      return `${rel} already exists: an ADR is not overwritten, add a new one or use Edit`;
    }
  }
  return null;
}

const PACKAGE_MANAGERS = new Set(['pnpm', 'npm', 'yarn']);
const DEPENDENCY_COMMANDS = new Set([
  'add', 'install', 'i', 'in', 'ci', 'it', 'cit', 'isntall', 'install-test', 'install-ci-test', 'remove', 'rm',
  'r', 'un', 'uninstall', 'unlink', 'update', 'up', 'upgrade', 'udpate', 'link', 'ln', 'dedupe', 'prune',
  'rebuild', 'import', 'patch', 'patch-commit', 'dlx', 'create', 'init',
]);
const PM_VALUE_OPTS = new Set(['-C', '--dir', '--filter', '-F', '--prefix', '--workspace', '--cwd']);
// Writers whose every operand is written, with the options that take the next word as a value.
const WRITE_ALL = {
  tee: [], rm: [], unlink: [], mkdir: ['-m', '--mode'],
  touch: ['-d', '--date', '-r', '--reference', '-t'],
  truncate: ['-s', '--size', '-r', '--reference'],
};
// Writers whose last operand is the destination.
const WRITE_LAST = {
  cp: ['-S', '--suffix'], mv: ['-S', '--suffix'], ln: ['-S', '--suffix'],
  install: ['-m', '--mode', '-o', '--owner', '-g', '--group', '-S', '--suffix'],
  rsync: ['--exclude', '--include', '--filter', '-f', '-e', '--rsh', '--exclude-from', '--include-from', '--chmod'],
};
const RSYNC_OUTPUT = /^--(log-file|write-batch|only-write-batch|backup-dir|temp-dir|partial-dir)(=(.*))?$/;
const UPDATE_FLAG = /^(--update(=.*)?|--u(=.*)?|-[A-Za-z]*u[A-Za-z]*(=.*)?)$/;

/** Split arguments into operands and the target directory of `-t` (not for rsync, where `-t` keeps times). */
function parseArgs(program, args, valueOpts) {
  const operands = [];
  const outputs = [];
  let targetDir = null;
  for (let i = 0; i < args.length; i++) {
    const { text } = args[i];
    if (text === '--') {
      operands.push(...args.slice(i + 1));
      break;
    }
    if (!text.startsWith('-') || text === '-') {
      operands.push(args[i]);
      continue;
    }
    if (program === 'rsync') {
      const output = RSYNC_OUTPUT.exec(text);
      if (output) outputs.push(output[2] ? { ...args[i], text: output[3] } : args[++i] ?? { text: '', dynamic: true });
      else if (text === '-T') outputs.push(args[++i] ?? { text: '', dynamic: true });
      else if (valueOpts.includes(text)) i++;
      continue;
    }
    if (program in WRITE_LAST) {
      const long = /^--target-directory(=(.*))?$/.exec(text);
      const short = /^-[A-Za-su-z]*t(.*)$/.exec(text);
      if (long || short) {
        const attached = long ? long[2] : short[1];
        targetDir = attached ? { ...args[i], text: attached } : args[++i] ?? { text: '', dynamic: true };
        continue;
      }
    }
    if (valueOpts.includes(text)) i++;
  }
  return { operands, outputs, targetDir };
}

/** The words a writing program would write to. */
function writeTargets(program, args) {
  if (Object.hasOwn(WRITE_ALL, program)) return parseArgs(program, args, WRITE_ALL[program]).operands;
  if (program === 'dd') {
    return args.filter((a) => a.text.startsWith('of=')).map((a) => ({ ...a, text: a.text.slice(3) }));
  }
  if (!Object.hasOwn(WRITE_LAST, program)) return [];
  const { operands, outputs, targetDir } = parseArgs(program, args, WRITE_LAST[program]);
  const flag = (short, long) => args.some((a) => a.text === long || (/^-[A-Za-z]+$/.test(a.text) && a.text.includes(short)));
  if (program === 'install' && flag('d', '--directory')) return operands;
  let sources = operands;
  let destination = targetDir;
  if (!destination) {
    if (program === 'ln' && operands.length === 1) {
      destination = { ...operands[0], text: basename(operands[0].text) };
    } else {
      destination = operands.at(-1);
      sources = operands.slice(0, -1);
    }
  }
  if (!destination) return outputs;
  const targets = [destination, ...outputs];
  // These change or alias the sources too.
  const touchesSources = program === 'mv' ||
    (program === 'ln' && !flag('s', '--symbolic')) ||
    (program === 'cp' && flag('l', '--link')) ||
    args.some((a) => a.text === '--remove-source-files');
  if (touchesSources) targets.push(...sources);
  return targets;
}

const quoteWord = (text) => `'${text.replaceAll("'", `'\\''`)}'`;

/** Test-writer checks for one program and its arguments (lexed words). */
function programVerdict(words, cwd, env) {
  const texts = words.map((w) => w.text);
  let at = programIndex(texts);
  while (at >= 0 && ['elif', 'until', 'builtin', 'coproc', 'corepack'].includes(texts[at])) {
    const next = programIndex(texts.slice(at + 1));
    at = next < 0 ? -1 : at + 1 + next;
  }
  if (at < 0) return null;
  const program = basename(texts[at]);
  const args = words.slice(at + 1);
  const argv = texts.slice(at + 1);
  /** A command started through another program (`pnpm exec`, `npx`, `find -exec`) is checked like any other. */
  const nested = (rest) => rest.length === 0 ? null
    : bashVerdict(rest.map((w) => quoteWord(w.text)).join(' '), 'test-writer') ?? programVerdict(rest, cwd, env);

  const runsTests = /^vitest(\.m?js)?(@.*)?$/.test(program) ||
    (program === 'node' && argv.some((a) => /^vitest(\.m?js)?$/.test(basename(a)))) ||
    (PACKAGE_MANAGERS.has(program) && argv.some((a) => /^(t|tst|test(:.*)?)$/.test(a))) ||
    ((PACKAGE_MANAGERS.has(program) || program === 'npx') && argv.some((a) => /^vitest(@.*)?$/.test(a)));
  if (runsTests && argv.some((a) => UPDATE_FLAG.test(a))) {
    return 'updating snapshots (vitest -u / --update) is not allowed for the test-writer';
  }
  if (program === 'drizzle-kit' || (['pnpm', 'npm', 'yarn', 'npx', 'node', 'tsx'].includes(program) &&
    argv.some((a) => /^drizzle-kit(@.*)?$/.test(basename(a))))) {
    return 'drizzle-kit is not allowed for the test-writer';
  }
  if ((PACKAGE_MANAGERS.has(program) && argv.some((a) => /^(arch:baseline|db:(generate|migrate|seed))$/.test(a))) ||
    (argv.some((a) => basename(a) === 'depcruise') || program === 'depcruise') && argv.some((a) => /(^|=)baseline$/.test(a))) {
    return 'architecture baselines and database scripts are not allowed for the test-writer';
  }
  if ((program === 'sed' || program === 'gsed') && argv.some((a) => /^(-[nErsuz]*i|--i)/.test(a))) {
    return 'in-place editing with sed is not allowed: use Edit on a test file';
  }
  if (program === 'perl' && argv.some((a) => /^-[acnplswWX0-9]*i/.test(a))) {
    return 'in-place editing with perl is not allowed: use Edit on a test file';
  }
  if (program === 'pnpx') return 'pnpx downloads packages and is not allowed';

  if (PACKAGE_MANAGERS.has(program)) {
    let afterFlag = false;
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (PM_VALUE_OPTS.has(a) || (program === 'npm' && a === '-w')) {
        i++;
        afterFlag = false;
      } else if (a.startsWith('-')) afterFlag = !a.includes('=');
      else if (DEPENDENCY_COMMANDS.has(a)) return `${program} ${a} changes or downloads dependencies and is not allowed`;
      else if (a === 'exec' || a === 'x') {
        let rest = args.slice(i + 1);
        while (rest[0]?.text.startsWith('-')) {
          const option = rest[0].text;
          if (option === '-y' || option === '--yes') return `${program} exec --yes downloads packages and is not allowed`;
          if (option === '-c' || option === '--call' || option === '--shell-mode') {
            const script = rest.slice(1).map((w) => w.text).join(' ');
            return testWriterVerdict(script, cwd, env);
          }
          rest = rest.slice(option === '--package' || option === '-p' ? 2 : 1);
        }
        return nested(rest);
      } else if (['run', 'run-script', 'test', 't'].includes(a)) return null;
      else if (afterFlag) {
        // Either the value of that flag or the command itself: check it as a command and keep looking.
        const reason = nested(args.slice(i));
        if (reason) return reason;
        afterFlag = false;
      } else return nested(args.slice(i)); // `pnpm <binary> …`
    }
    return program === 'yarn' && !argv.some((a) => a === '--version' || a === '-v')
      ? 'a bare yarn installs dependencies and is not allowed' : null;
  }
  if (program === 'npx') {
    let i = 0;
    for (; i < argv.length && argv[i].startsWith('-'); i++) {
      if (argv[i] === '-y' || argv[i] === '--yes') return 'npx --yes downloads packages and is not allowed';
      if (argv[i] === '-c' || argv[i] === '--call') return testWriterVerdict(argv[i + 1] ?? '', cwd, env);
      if (argv[i] === '-p' || argv[i] === '--package') i++;
    }
    return nested(args.slice(i));
  }
  if (SHELLS.has(program)) {
    const c = argv.findIndex((a) => /^-[a-z]*c$/.test(a));
    return c >= 0 ? testWriterVerdict(argv[c + 1] ?? '', cwd, env) : null;
  }
  if (program === 'eval') return testWriterVerdict(argv.join(' '), cwd, env);
  if (program === 'find') {
    if (argv.some((a) => a === '-delete' || /^-f(print0?|printf|ls)$/.test(a))) {
      return 'find may not delete or write files for the test-writer';
    }
    for (let i = 0; i < argv.length; i++) {
      if (!/^-(exec|execdir|ok|okdir)$/.test(argv[i])) continue;
      const end = argv.findIndex((a, j) => j > i && (a === ';' || a === '+'));
      const reason = nested(args.slice(i + 1, end < 0 ? undefined : end));
      if (reason) return reason;
    }
    return null;
  }
  if (program === 'git') {
    // `git diff --output=<file>` writes a file although the subcommand only reads.
    const outputs = args.flatMap((a, i) => {
      if (a.text === '--output') return [args[i + 1] ?? { text: '', dynamic: true }];
      return a.text.startsWith('--output=') ? [{ ...a, text: a.text.slice('--output='.length) }] : [];
    });
    return targetsVerdict(outputs, cwd, env);
  }
  const writes = Object.hasOwn(WRITE_ALL, program) || Object.hasOwn(WRITE_LAST, program) || program === 'dd';
  if (!writes) return null;
  if (texts.slice(0, at).some((w) => basename(w) === 'xargs')) {
    return `xargs ${program} hides what is written and is not allowed`;
  }
  const targets = writeTargets(program, args);
  // Copying into an existing directory writes <directory>/<name>, which may itself be a link.
  if ((program === 'cp' || program === 'mv') && targets.length) {
    const directory = targets[0];
    if (!directory.dynamic && directory.text && destinations(directory.text, cwd).some((d) => statOf(d)?.isDirectory())) {
      for (const source of args.filter((a) => !a.text.startsWith('-') && a !== directory)) {
        const child = join(resolve(cwd ?? '/', directory.text), basename(source.text));
        if (statOf(child)?.isSymbolicLink()) targets.push({ text: child, dynamic: false });
      }
    }
  }
  return targetsVerdict(targets, cwd, env);
}

function targetsVerdict(targets, cwd, env) {
  for (const { text, dynamic } of targets) {
    if (text === '/dev/null' && !dynamic) continue;
    if (dynamic || text === '') {
      return `write targets must be literal paths without variables, globs or substitutions, not "${text}"`;
    }
    const reason = testPathReason(text, cwd, env);
    if (reason) return reason;
  }
  return null;
}

/** Reason to refuse a test-writer's Bash command, or null. */
function testWriterVerdict(command, cwd, env) {
  const shared = bashVerdict(command, 'test-writer');
  if (shared) return shared;
  for (const { words, redirects, stdin } of lex(command)) {
    let reason = targetsVerdict(redirects, cwd, env) ?? programVerdict(words, cwd, env);
    // A shell reading a here-document runs it.
    const at = programIndex(words.map((w) => w.text));
    if (!reason && at >= 0 && SHELLS.has(basename(words[at].text))) {
      for (const script of stdin) reason ??= testWriterVerdict(script, cwd, env);
    }
    if (reason) return reason;
  }
  return null;
}

/** Real locations the path rules compare against. Read only when a rule needs them. */
function defaultEnv(input) {
  return {
    get projectDir() {
      return realpathSync(process.env.CLAUDE_PROJECT_DIR ?? input.cwd);
    },
    get scratchRoot() {
      return `${realpathSync(tmpdir())}/claude-${process.getuid()}`;
    },
  };
}

/** Reason to refuse a PreToolUse call, or null. */
export function verdict(input, env = defaultEnv(input)) {
  const { tool_name: tool, tool_input: args = {}, agent_type: agent, cwd } = input;
  if (tool === 'Agent' || tool === 'Task') {
    if (IN_PLACE.has(args.subagent_type) && args.isolation) {
      return `${args.subagent_type} must run in the current working tree and branch: call it without "isolation"`;
    }
    return null;
  }
  if (READ_ONLY.has(agent) && (WRITE_TOOLS.has(tool) || tool === 'Bash')) {
    return `${agent} is read-only: ${tool} is not allowed`;
  }
  if (agent === 'doc-writer') {
    if (tool === 'Bash' || tool === 'NotebookEdit') return `${tool} is not allowed for the doc-writer`;
    if (WRITE_TOOLS.has(tool)) return pathVerdict(agent, tool, args, cwd, env);
  }
  if (agent === 'test-writer') {
    if (tool === 'Bash') return testWriterVerdict(String(args.command ?? ''), cwd, env);
    if (WRITE_TOOLS.has(tool)) return pathVerdict(agent, tool, args, cwd, env);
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
