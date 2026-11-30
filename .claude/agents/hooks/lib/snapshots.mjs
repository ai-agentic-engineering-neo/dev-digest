// Snapshots of production files the test-writer mutates on purpose (decision D2 = B).
// test-writer-guard takes a snapshot before the first Edit of a file; test-writer's stop check restores every
// snapshot that differs from the file on disk and then clears the agent's snapshot directory.
// Keyed by agent_id only: without one the guard refuses production edits, so a stale snapshot from another
// run can never overwrite later changes.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isMutablePath } from './test-paths.mjs';

export function snapshotDir(agentId, base = tmpdir()) {
  return join(base, 'devdigest-test-writer', String(agentId).replace(/[^\w-]/g, '_'));
}

/** Copy `rel` once (the first snapshot is the original); returns true when a new snapshot was written. */
export function takeSnapshot(projectDir, rel, agentId, base) {
  const src = join(projectDir, rel);
  if (!existsSync(src)) return false;
  const dir = snapshotDir(agentId, base);
  const dest = join(dir, encodeURIComponent(rel));
  if (existsSync(dest)) return false;
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  return true;
}

/** Restore every snapshot whose file differs on disk; returns the restored repo paths. */
export function restoreSnapshots(projectDir, agentId, base) {
  const dir = snapshotDir(agentId, base);
  if (!existsSync(dir)) return [];
  const restored = [];
  for (const name of readdirSync(dir)) {
    const rel = decodeURIComponent(name);
    // Only paths the guard could have snapshotted: never outside the repo, never a protected or test path, even if a
    // file was planted in the snapshot dir under an encoded name such as `%2Egit%2Fhooks%2Fpre-commit`.
    if (rel.startsWith('/') || rel.split('/').includes('..') || !isMutablePath(rel)) continue;
    const snap = join(dir, name);
    const target = join(projectDir, rel);
    const same = existsSync(target) && readFileSync(target).equals(readFileSync(snap));
    if (!same) {
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(snap, target);
      restored.push(rel);
    }
  }
  return restored.sort();
}

export function clearSnapshots(agentId, base) {
  rmSync(snapshotDir(agentId, base), { recursive: true, force: true });
}
