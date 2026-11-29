// GitHub side: commit status and PR-body summary, through the gh CLI. Every function degrades to
// { ok: false, reason } instead of throwing, so a missing gh or no network never breaks the local review.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git } from './git.mjs';
import { replaceSummaryBlock, markSummaryStale, statusDescription } from './render.mjs';

export const STATUS_CONTEXT = 'pr-self-review';

function gh(args, { cwd, timeout = 30_000 } = {}) {
  const r = spawnSync('gh', args, { cwd, encoding: 'utf8', timeout, stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.error) return { ok: false, reason: r.error.code === 'ENOENT' ? 'gh CLI is not installed' : r.error.message };
  if (r.status !== 0) return { ok: false, reason: (r.stderr || r.stdout || `gh exited ${r.status}`).trim().split('\n')[0] };
  return { ok: true, stdout: r.stdout };
}

export function ghAvailable() {
  return gh(['--version']).ok;
}

/** True when some remote-tracking branch already contains the commit (a status needs a pushed sha). */
export function isPushed(root, sha) {
  const out = git(['branch', '-r', '--contains', sha], { cwd: root, allowFail: true });
  return Boolean(out && out.trim());
}

export function postStatus(root, result) {
  if (!isPushed(root, result.headSha)) return { ok: false, reason: `HEAD ${result.headSha.slice(0, 7)} is not pushed yet` };
  const state = result.verdict === 'PASS' ? 'success' : 'failure';
  const r = gh(
    [
      'api', '-X', 'POST', `repos/{owner}/{repo}/statuses/${result.headSha}`,
      '-f', `state=${state}`,
      '-f', `context=${STATUS_CONTEXT}`,
      '-f', `description=${statusDescription(result)}`,
    ],
    { cwd: root },
  );
  return r.ok ? { ok: true, state } : r;
}

export function currentPr(root) {
  const r = gh(['pr', 'view', '--json', 'number,body,headRefOid,url'], { cwd: root });
  if (!r.ok) return { ok: false, reason: r.reason };
  try {
    return { ok: true, pr: JSON.parse(r.stdout) };
  } catch {
    return { ok: false, reason: 'could not parse gh pr view output' };
  }
}

/**
 * Put the summary block into the open PR's body. `fresh` = the review matches the PR head;
 * otherwise an existing block is only marked stale.
 */
export function syncPrSummary(root, { summary, fresh, headSha }) {
  const cur = currentPr(root);
  if (!cur.ok) return cur;
  const body = cur.pr.body ?? '';
  const next = fresh ? replaceSummaryBlock(body, summary) : markSummaryStale(body, headSha);
  if (next === body) return { ok: true, changed: false, url: cur.pr.url };
  const dir = mkdtempSync(join(tmpdir(), 'pr-self-review-body-'));
  try {
    const file = join(dir, 'body.md');
    writeFileSync(file, next);
    const r = gh(['pr', 'edit', String(cur.pr.number), '--body-file', file], { cwd: root });
    return r.ok ? { ok: true, changed: true, url: cur.pr.url } : r;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
