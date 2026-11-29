// A snapshot of "all open local changes": working tree (incl. staged) + untracked files vs the merge base.
// The same function feeds collect.mjs (what to review) and the gate (is the review still fresh?).
import {
  resolveBase,
  trackedDiff,
  parseDiff,
  nameStatus,
  untrackedFiles,
  dirtyTrackedFiles,
  readWorkingFile,
  syntheticNewFileDiff,
  isBinary,
  headSha,
  branchName,
} from './git.mjs';
import { matchAny } from './glob.mjs';
import { sha256 } from './state.mjs';

export function takeSnapshot(root, routing, { baseRef, fetch = true } = {}) {
  const ignore = routing.ignore ?? [];
  const base = resolveBase(root, { baseRef, fetch });
  const parsed = parseDiff(trackedDiff(root, base.mergeBase));

  const files = [];
  for (const { status, path } of nameStatus(root, base.mergeBase)) {
    if (matchAny(path, ignore)) continue;
    const diff = parsed.get(path) ?? { text: '', binary: false, added: [], removed: 0, removedLines: [] };
    files.push({ path, status, untracked: false, binary: diff.binary, diff });
  }
  for (const path of untrackedFiles(root)) {
    if (matchAny(path, ignore)) continue;
    const buf = readWorkingFile(root, path) ?? Buffer.alloc(0);
    const diff = parseDiff(syntheticNewFileDiff(path, buf)).get(path) ?? { text: '', binary: false, added: [], removed: 0, removedLines: [] };
    files.push({ path, status: 'A', untracked: true, binary: isBinary(buf), diff });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const diffHash = sha256(files.map((f) => `${f.status}\0${f.path}\0${f.diff.text}`).join('\0\0'));
  const dirtyTracked = dirtyTrackedFiles(root).filter((p) => !matchAny(p, ignore));

  return {
    base,
    headSha: headSha(root),
    branch: branchName(root),
    files,
    diffHash,
    dirtyTracked,
  };
}
