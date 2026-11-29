#!/usr/bin/env node
/**
 * Publish the gate's verdict on HEAD as a GitHub commit status, so a branch-protection rule that
 * requires the status context (config.json → githubStatus.context) blocks merging while the gate
 * would block opening the PR.
 *
 *   node .claude/skills/pr-self-review/scripts/post-status.mjs [--dry-run]
 *
 * Does nothing (exit 0) when HEAD is not on the upstream branch yet: the status is posted by the
 * PostToolUse hook right after `git push`. Uses `gh api`, so `gh auth login` must be done.
 * States: success = reviewed (or small unreviewed change), no criticals · failure = criticals ·
 * pending = review needed or a check could not run (a required pending status also blocks the merge).
 */
import { fileURLToPath } from 'node:url';
import { headSha, loadConfig, repoRoot, run } from './lib.mjs';
import { evaluate } from './evaluate.mjs';

export function postStatus(root, { dryRun = false, quiet = false } = {}) {
  const config = loadConfig();
  const head = headSha(root);
  const upstream = run('git', ['rev-parse', '@{u}'], { cwd: root });
  if (upstream.code !== 0 || upstream.stdout.trim() !== head) {
    return { posted: false, message: quiet ? '' : 'HEAD is not pushed to its upstream yet; nothing to post.' };
  }
  const d = evaluate(root, 'pr', config);
  const st = d.status;
  const description = d.reason.split('\n')[0].slice(0, 139);
  const args = ['api', '-X', 'POST', `repos/{owner}/{repo}/statuses/${head}`,
    '-f', `state=${st}`, '-f', `context=${config.githubStatus.context}`, '-f', `description=${description}`];
  if (dryRun) return { posted: false, message: `would run: gh ${args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}` };
  const r = run('gh', args, { cwd: root, timeout: 20_000 });
  if (r.code !== 0) return { posted: false, message: `could not post commit status (${r.stderr.trim().split('\n')[0]})` };
  return { posted: true, message: `commit status ${config.githubStatus.context}=${st} on ${head.slice(0, 8)}` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = repoRoot();
  const r = postStatus(root, { dryRun: process.argv.includes('--dry-run') });
  console.log(r.message);
}
