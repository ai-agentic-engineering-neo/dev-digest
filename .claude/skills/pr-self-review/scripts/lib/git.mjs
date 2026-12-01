// Thin git helpers. Every call is synchronous and repo-relative; nothing here writes to the repo.
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync, readlinkSync } from 'node:fs';
import { resolve } from 'node:path';

export function git(args, { cwd, allowFail = false, maxBuffer = 256 * 1024 * 1024 } = {}) {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=off', ...args], {
      cwd,
      encoding: 'utf8',
      maxBuffer,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (allowFail) return null;
    const stderr = err.stderr ? String(err.stderr).trim() : '';
    throw new Error(`git ${args.join(' ')} failed: ${stderr || err.message}`);
  }
}

export function repoRoot(cwd = process.cwd()) {
  return git(['rev-parse', '--show-toplevel'], { cwd }).trim();
}

/** Per-worktree state dir inside .git (never committed). */
export function stateDirFor(root) {
  const out = git(['rev-parse', '--path-format=absolute', '--git-path', 'pr-self-review'], { cwd: root }).trim();
  return resolve(root, out);
}

export function headSha(root) {
  return git(['rev-parse', 'HEAD'], { cwd: root }).trim();
}

export function branchName(root) {
  return git(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: root }).trim();
}

function refExists(root, ref) {
  return git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root, allowFail: true }) !== null;
}

function hasRemote(root, name) {
  const remotes = git(['remote'], { cwd: root, allowFail: true }) ?? '';
  return remotes.split('\n').map((s) => s.trim()).includes(name);
}

/**
 * Resolve the base to diff against.
 * Order: explicit ref (arg or PR_SELF_REVIEW_BASE) → origin/main (fetched first) → main.
 */
export function resolveBase(root, { baseRef, fetch = true } = {}) {
  const warnings = [];
  const explicit = baseRef || process.env.PR_SELF_REVIEW_BASE;
  let ref = null;
  if (explicit) {
    if (!refExists(root, explicit)) throw new Error(`base ref "${explicit}" does not exist`);
    ref = explicit;
  } else {
    if (hasRemote(root, 'origin')) {
      if (fetch) {
        const ok = git(['fetch', '--quiet', 'origin', 'main'], { cwd: root, allowFail: true });
        if (ok === null) warnings.push('git fetch origin main failed (offline?); using the last fetched origin/main');
      }
      if (refExists(root, 'origin/main')) ref = 'origin/main';
    }
    if (!ref && refExists(root, 'main')) {
      ref = 'main';
      warnings.push('origin/main not found; diffing against local main');
    }
    if (!ref) throw new Error('no base ref: neither origin/main nor main exists (pass --base <ref>)');
  }
  const mergeBase = git(['merge-base', ref, 'HEAD'], { cwd: root }).trim();
  return { ref, mergeBase, warnings };
}

/** Subjects of merge commits on `ref` (most recent first), for "was this branch merged already?". */
export function mergeSubjects(root, ref) {
  return git(['log', '--merges', '--format=%s', '-n', '500', ref], { cwd: root, allowFail: true }) ?? '';
}

/** A file's text at `ref` (e.g. the merge base), or null when it does not exist there. */
export function fileAtRef(root, ref, path) {
  return git(['show', `${ref}:${path}`], { cwd: root, allowFail: true }) ?? null;
}

export function commitMessages(root, mergeBase) {
  return git(['log', '--format=%s%n%b', `${mergeBase}..HEAD`], { cwd: root, allowFail: true }) ?? '';
}

/** Working tree (incl. staged) vs base, tracked files only. */
export function trackedDiff(root, mergeBase) {
  return git(['diff', '--no-color', '--no-ext-diff', '--no-renames', '--binary', mergeBase], { cwd: root });
}

export function nameStatus(root, mergeBase) {
  const out = git(['diff', '--no-renames', '--name-status', '-z', mergeBase], { cwd: root });
  const parts = out.split('\0').filter(Boolean);
  const files = [];
  for (let i = 0; i < parts.length; i += 2) files.push({ status: parts[i][0], path: parts[i + 1] });
  return files;
}

/** Untracked, not ignored. Nested repos/worktrees show up as "dir/" and are dropped. */
export function untrackedFiles(root) {
  const out = git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd: root });
  return out.split('\0').filter((p) => p && !p.endsWith('/'));
}

/** Paths of tracked files with staged or unstaged changes vs HEAD. */
export function dirtyTrackedFiles(root) {
  const out = git(['status', '--porcelain=v1', '-z', '--untracked-files=no'], { cwd: root });
  const entries = out.split('\0').filter(Boolean);
  const paths = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    paths.push(e.slice(3));
    if (e[0] === 'R' || e[0] === 'C') i++; // rename source follows
  }
  return paths;
}

export const MAX_UNTRACKED_BYTES = 512 * 1024;

/**
 * Content of an untracked file as reviewers will see it. Symlinks are never followed (an untracked link to
 * ~/.aws/credentials must not end up in an LLM prompt): they show as "symlink → target", like git does.
 * Files above MAX_UNTRACKED_BYTES are replaced by a stub.
 */
export function readWorkingFile(root, path) {
  const abs = resolve(root, path);
  let st;
  try {
    st = lstatSync(abs);
  } catch {
    return null;
  }
  if (st.isSymbolicLink()) return Buffer.from(`symlink → ${readlinkSync(abs)}\n`);
  if (!st.isFile()) return null;
  if (st.size > MAX_UNTRACKED_BYTES) return Buffer.from(`[pr-self-review: ${st.size} bytes, too large to inline]\n`);
  return readFileSync(abs);
}

export function isBinary(buf) {
  if (!buf) return false;
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

/** A unified diff for an untracked file, so reviewers see it like any other change. */
export function syntheticNewFileDiff(path, buf) {
  if (isBinary(buf)) return `diff --git a/${path} b/${path}\nnew file mode 100644\nBinary files /dev/null and b/${path} differ\n`;
  const text = buf.toString('utf8');
  const lines = text.length === 0 ? [] : text.replace(/\n$/, '').split('\n');
  const body = lines.map((l) => `+${l}`).join('\n');
  return (
    `diff --git a/${path} b/${path}\nnew file mode 100644\n--- /dev/null\n+++ b/${path}\n` +
    (lines.length ? `@@ -0,0 +1,${lines.length} @@\n${body}\n` : '')
  );
}

/**
 * Split a unified diff into per-file chunks.
 * Returns Map<path, { text, binary, added: [{ line, content }], removed: number, removedLines: string[] }>.
 */
export function parseDiff(diffText) {
  const files = new Map();
  if (!diffText) return files;
  const chunks = diffText.split(/^(?=diff --git )/m).filter((c) => c.startsWith('diff --git '));
  for (const chunk of chunks) {
    const lines = chunk.split('\n');
    let path = null;
    const plus = lines.find((l) => l.startsWith('+++ '));
    const minus = lines.find((l) => l.startsWith('--- '));
    if (plus && plus !== '+++ /dev/null') path = plus.slice(4).replace(/^b\//, '');
    else if (minus && minus !== '--- /dev/null') path = minus.slice(4).replace(/^a\//, '');
    else {
      const m = lines[0].match(/^diff --git a\/(.+) b\/(.+)$/);
      path = m ? m[2] : null;
    }
    if (!path) continue;
    const binary = /^(Binary files |GIT binary patch)/m.test(chunk);
    const added = [];
    const removedLines = [];
    let newLine = 0;
    let inHunk = false;
    for (const l of lines) {
      const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (h) {
        newLine = Number(h[1]);
        inHunk = true;
        continue;
      }
      // File headers (---/+++) always precede the first @@, so inside a hunk every +/- is content.
      if (!inHunk) continue;
      if (l.startsWith('+')) {
        added.push({ line: newLine, content: l.slice(1) });
        newLine++;
      } else if (l.startsWith('-')) {
        removedLines.push(l.slice(1));
      } else if (l.startsWith(' ')) {
        newLine++;
      }
    }
    files.set(path, { text: chunk, binary, added, removed: removedLines.length, removedLines });
  }
  return files;
}
