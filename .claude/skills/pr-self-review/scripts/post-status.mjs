#!/usr/bin/env node
/**
 * Publish the last self-review verdict as a GitHub commit status on HEAD, so a branch-protection
 * rule that requires the status context (config.json → githubStatus.context) blocks merging until a
 * full, passing review of exactly that commit exists.
 *
 *   node .claude/skills/pr-self-review/scripts/post-status.mjs [--dry-run]
 *
 * Does nothing (exit 0) when HEAD is not on the upstream branch yet: the status is posted by the
 * PostToolUse hook right after `git push`. Uses `gh api`, so `gh auth login` must be done.
 * States: success = full passing review of HEAD · failure = criticals · pending = missing, stale,
 * quick-only or incomplete (a required pending status also blocks the merge).
 */
import { fileURLToPath } from 'node:url';
import { gateDecision, headSha, isDirty, loadConfig, readJson, repoRoot, resolveBase, run, statePaths } from './lib.mjs';

export function postStatus(root, { dryRun = false, quiet = false } = {}) {
  const config = loadConfig();
  const head = headSha(root);
  const upstream = run('git', ['rev-parse', '@{u}'], { cwd: root });
  if (upstream.code !== 0 || upstream.stdout.trim() !== head) {
    return { posted: false, message: quiet ? '' : 'HEAD is not pushed to its upstream yet; nothing to post.' };
  }
  const state = readJson(statePaths(root).lastRun);
  const current = { head, base: resolveBase(root, state?.baseRef ?? config.base), dirty: isDirty(root) };
  const d = gateDecision(state, current, 'pr');
  const st = d.allow ? 'success' : state?.verdict === 'block' && state.head === head ? 'failure' : 'pending';
  const c = state?.counts;
  const description = (d.allow
    ? `passed: ${c.high} high, ${c.medium} medium, ${c.low} low`
    : st === 'failure' ? `${c.critical} critical finding(s) — run /pr-self-review` : d.reason).slice(0, 139);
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
