#!/usr/bin/env node
// PreToolUse hook for the `planner` subagent (wired in .claude/agents/planner.md frontmatter).
// The planner gets Bash only to read git history. This hook lets through read-only commands from an
// allowlist and blocks everything else with exit 2 (stderr goes back to the agent).
//
// Best-effort guard for an honest agent, not a sandbox: it parses the command text conservatively and
// refuses anything it cannot classify (command substitution, unknown commands, output redirection).
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SIMPLE_COMMANDS = new Set([
  'cd', 'pwd', 'ls', 'cat', 'head', 'tail', 'wc', 'grep', 'jq', 'sort', 'uniq', 'cut', 'tr', 'diff',
  'echo', 'basename', 'dirname', 'realpath', 'stat', 'true',
]); // `file` is out: `file -C -m x` writes x.mgc. sort and uniq also pass FLAG_ALLOWLISTS below.

const GIT_SUBCOMMANDS = new Set([
  'log', 'show', 'diff', 'grep', 'blame', 'rev-parse', 'status', 'ls-files', 'ls-tree', 'cat-file',
  'shortlog', 'merge-base', 'describe', 'branch', 'remote', 'rev-list', 'name-rev',
]);
const GIT_BRANCH_FLAGS = new Set(['--show-current', '-a', '--all', '-r', '--remotes', '-l', '--list', '-v', '-vv']);
const GIT_REMOTE_FLAGS = new Set(['-v', '--verbose']);
const FIND_FORBIDDEN = new Set(['-delete', '-exec', '-execdir', '-ok', '-okdir', '-fprint', '-fprint0', '-fprintf', '-fls']);
const GH_READ = { pr: new Set(['view', 'list', 'diff']), issue: new Set(['view', 'list']) };

/**
 * Split a command line into segments of words, honouring quotes. Returns { segments } or { error }.
 * Operators |, ||, &&, ; and newlines separate segments. Output redirection is allowed only to
 * /dev/null or as fd duplication (2>&1). Background `&`, `$(...)`, backticks and process substitution
 * are refused outright.
 */
/**
 * Bash expands `$…` (also inside double quotes) and `{a,b}`/`{a..b}` after this hook has read the text, so
 * `{-u,x}`, `x${IFS}-u` or `$'\x6f'` would turn into flags the checks never saw. Refuse them.
 * A `$` that bash keeps literal (end of word, before a space or a closing quote, e.g. `grep "foo$"`) is fine.
 * @returns {string|null}
 */
export function shellExpansion(s) {
  let bare = ''; // text outside quotes, with each quoted span replaced by its quote char
  let dq = ''; // text inside double quotes
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (c === "'") {
      const j = s.indexOf("'", i + 1);
      bare += "'";
      if (j < 0) break;
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      for (; j < s.length && s[j] !== '"'; j++) {
        if (s[j] === '\\') j++;
        else dq += s[j];
      }
      dq += ' ';
      bare += '"';
      i = j;
    } else {
      bare += c;
    }
  }
  if (/\$[\w{(@*#?$!'"-]/.test(bare) || /\$[\w{(@*#?$!-]/.test(dq)) return 'shell parameter expansion ($…) is not allowed';
  if (/\{[^{}\s]*(?:,|\.\.)[^{}\s]*\}/.test(bare)) return 'shell brace expansion ({a,b}) is not allowed';
  // zsh runs commands from glob qualifiers `*(e:'cmd':)` and from `=(cmd)`; subshells `( … )` are not needed either.
  if (/[()]/.test(bare)) return 'unquoted ( or ) is not allowed (subshells, zsh glob qualifiers and =(…))';
  return null;
}

export function tokenize(cmd) {
  const s = String(cmd ?? '');
  if (/\$\(|`|<\(|>\(/.test(s)) return { error: 'command or process substitution is not allowed' };
  const expansion = shellExpansion(s);
  if (expansion) return { error: expansion };
  const segments = [];
  let words = [];
  let word = '';
  let inWord = false;
  const endWord = () => {
    if (inWord) words.push(word);
    word = '';
    inWord = false;
  };
  const endSegment = () => {
    endWord();
    if (words.length) segments.push(words);
    words = [];
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") {
      const j = s.indexOf("'", i + 1);
      if (j < 0) return { error: 'unbalanced quote' };
      word += s.slice(i + 1, j);
      inWord = true;
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      while (j < s.length && s[j] !== '"') j += s[j] === '\\' ? 2 : 1;
      if (j >= s.length) return { error: 'unbalanced quote' };
      word += s.slice(i + 1, j).replace(/\\(.)/g, '$1');
      inWord = true;
      i = j;
    } else if (c === '\\' && i + 1 < s.length) {
      word += s[i + 1];
      inWord = true;
      i++;
    } else if (c === ' ' || c === '\t') {
      endWord();
    } else if (c === '\n' || c === ';') {
      endSegment();
    } else if (c === '|') {
      endSegment();
      if (s[i + 1] === '|') i++;
    } else if (c === '&') {
      if (s[i + 1] === '&') {
        endSegment();
        i++;
      } else if (s[i - 1] === '>' || s[i - 1] === '<') {
        word += c; // part of 2>&1, handled below
        inWord = true;
      } else {
        return { error: 'background jobs (&) are not allowed' };
      }
    } else if (c === '>') {
      // Allow N>&M and >/dev/null, N>/dev/null; refuse any other output redirection.
      // `>&2` is an fd duplication only as a whole token: `>&2x` redirects stdout and stderr to the file `2x`.
      const fdDup = s.slice(i + 1).match(/^&(?:\d+|-)(?=$|[\s;|&])/);
      const rest = s.slice(i + 1).replace(/^>/, '').trimStart();
      if (fdDup) {
        if (inWord && /^\d$/.test(word)) { word = ''; inWord = false; } // the "2" of 2>&1 is not an argument
        endWord();
        i += fdDup[0].length;
      } else if (rest.startsWith('/dev/null') && !/^\/dev\/null[^\s;|&]/.test(rest)) {
        if (inWord && /^\d$/.test(word)) { word = ''; inWord = false; }
        endWord();
        i = s.indexOf('/dev/null', i) + '/dev/null'.length - 1;
      } else {
        return { error: 'output redirection to a file is not allowed' };
      }
    } else {
      word += c;
      inWord = true;
    }
  }
  endSegment();
  return { segments };
}

function checkGit(args) {
  let i = 0;
  while (i < args.length && args[i].startsWith('-')) {
    if (args[i] === '-C') i += 2;
    else if (args[i] === '--no-pager') i += 1;
    else return `git option ${args[i]} before the subcommand is not allowed`;
  }
  const sub = args[i];
  const rest = args.slice(i + 1);
  if (!sub) return 'bare git is not allowed';
  if (!GIT_SUBCOMMANDS.has(sub)) return `git ${sub} is not read-only`;
  if (rest.some((a) => a.startsWith('--output') || a === '--ext-diff' || a === '-O' || a.startsWith('--open-files-in-pager'))) {
    return `git ${sub} with a writing or program-running flag is not allowed`;
  }
  // git grep -O<cmd> runs <cmd> through the shell: refuse O in any short-flag cluster (-O'cmd', -iO'cmd') and any
  // abbreviation of --open-files-in-pager (--op, --open=…), which git's option parser accepts.
  if (sub === 'grep' && rest.some((a) => /^-[^-]*O/.test(a) || /^--op/.test(a))) {
    return 'git grep -O/--open-files-in-pager runs a program; it is not allowed';
  }
  if (sub === 'branch' && rest.some((a) => !GIT_BRANCH_FLAGS.has(a))) return 'git branch may only list branches';
  if (sub === 'remote' && rest.some((a) => !GIT_REMOTE_FLAGS.has(a))) return 'git remote may only list remotes';
  return null;
}

/** File operands of `uniq [OPTION]... [INPUT [OUTPUT]]`, skipping the values of -f/-s/-w and their long forms. */
export function uniqOperands(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (/^(-[fsw]|--(skip-fields|skip-chars|check-chars))$/.test(a)) { i++; continue; }
    if (a.startsWith('-') && a !== '-') continue;
    out.push(a);
  }
  return out;
}

const ENV_FILE = /(^|[/:])\.env(?!\.example$)(\.[^/]*)?$/i; // also `git show HEAD:.env`

/**
 * Flag allowlists for allowlisted commands whose other flags write files or run programs. Deny-lists here kept
 * failing review: `sort -o`, then `-oFILE`/`-uo`, then `sort --compress-program=sh` (runs any program).
 * Each returns the first argument that is not allowed, or undefined. Abbreviated long options are refused.
 * @returns {string|undefined}
 */
function flagAllowlist({ cluster, valueFlags = '', long = [], longWithValue = [] }) {
  const clusterRe = new RegExp(`^-[${cluster}]*(?:[${valueFlags || '\\b'}].*)?$`);
  const needsValue = valueFlags ? new RegExp(`^-[${cluster}]*[${valueFlags}]$`) : null;
  const longRe = new RegExp(`^--(?:${long.join('|') || '(?!)'})$`);
  const longValueRe = new RegExp(`^--(?:${longWithValue.join('|') || '(?!)'})=.+$`);
  return (args) => {
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-' || a === '--' || !a.startsWith('-')) continue;
      if (a.startsWith('--')) {
        if (longRe.test(a) || longValueRe.test(a)) continue;
        return a;
      }
      if (needsValue?.test(a)) { i++; continue; }
      if (clusterRe.test(a)) continue;
      return a;
    }
    return undefined;
  };
}

const FLAG_ALLOWLISTS = {
  sort: flagAllowlist({
    cluster: 'bcdfghiMnRrsuVz',
    valueFlags: 'kt',
    long: ['numeric-sort', 'reverse', 'unique', 'ignore-case', 'human-numeric-sort', 'version-sort', 'stable',
      'ignore-leading-blanks', 'general-numeric-sort', 'month-sort', 'check', 'zero-terminated', 'dictionary-order'],
    longWithValue: ['key', 'field-separator'],
  }),
  uniq: flagAllowlist({
    cluster: 'cdiuz',
    valueFlags: 'fsw',
    long: ['count', 'repeated', 'unique', 'ignore-case', 'zero-terminated'],
    longWithValue: ['skip-fields', 'skip-chars', 'check-chars'],
  }),
};

function checkSegment(words) {
  const [cmd, ...args] = words;
  const envArg = args.find((a) => ENV_FILE.test(a));
  if (envArg) return `${envArg}: .env files hold secrets; read .env.example for variable names`;
  if (cmd === 'git') return checkGit(args);
  if (cmd === 'find') {
    const bad = args.find((a) => FIND_FORBIDDEN.has(a));
    return bad ? `find ${bad} is not allowed` : null;
  }
  if (cmd === 'gh') {
    const allowed = GH_READ[args[0]];
    return allowed && allowed.has(args[1]) ? null : `gh ${args.slice(0, 2).join(' ')} is not a read command`;
  }
  if (FLAG_ALLOWLISTS[cmd]) {
    const bad = FLAG_ALLOWLISTS[cmd](args);
    if (bad) return `${cmd} ${bad} is not on the read-only flag allowlist`;
  }
  if (cmd === 'uniq' && uniqOperands(args).length > 1) return 'uniq writes to its second file operand';
  if (SIMPLE_COMMANDS.has(cmd)) return null;
  return `\`${cmd}\` is not on the planner's read-only allowlist`;
}

/**
 * @param {string} cmd
 * @param {{ allowSegment?: (words: string[]) => boolean }} [opts] extra per-segment allowlist (reviewer profiles)
 * @returns {string|null} reason to block, or null to allow
 */
export function checkCommand(cmd, { allowSegment } = {}) {
  const { segments, error } = tokenize(cmd);
  if (error) return error;
  if (!segments.length) return null;
  for (const words of segments) {
    if (allowSegment?.(words)) continue;
    const reason = checkSegment(words);
    if (reason) return reason;
  }
  return null;
}

function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  } catch {
    process.stderr.write('planner-readonly-bash: could not parse hook input; blocking.\n');
    process.exit(2);
  }
  if (input.tool_name !== 'Bash') process.exit(0);
  const reason = checkCommand(input.tool_input?.command);
  if (!reason) process.exit(0);
  process.stderr.write(
    `Blocked: the planner is read-only (${reason}).\n` +
      'Allowed: git log/show/diff/grep/blame/rev-parse/status/ls-files/…, ls, cat, head, tail, wc, grep, jq, find ' +
      '(no -exec/-delete), sort, uniq, cut, tr, diff, gh pr|issue view/list. No redirection to files, no $(…).\n' +
      'Prefer the Read, Grep and Glob tools; put anything that needs other commands under "Risks & open questions".\n',
  );
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
