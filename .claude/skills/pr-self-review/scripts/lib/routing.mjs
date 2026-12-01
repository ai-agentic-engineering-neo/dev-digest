// File → skill routing, skill coverage check and spec matching. Pure functions over plain data,
// except listSkillDirs/readScope which read .claude/skills of the repo under review.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { matchAny, globToRegExp } from './glob.mjs';

/** Skills whose rules match this file. `addedText` is the file's added lines joined by \n. */
export function routeFile(path, addedText, config, { mode = 'full' } = {}) {
  const out = [];
  for (const [name, rule] of Object.entries(config.skills ?? {})) {
    if (!rule.review) continue;
    if (mode === 'quick' && !rule.quick) continue;
    const byPath = matchAny(path, rule.include ?? []) && !matchAny(path, rule.exclude ?? []);
    const byContent =
      !byPath && rule.contentRegex && /\.(m|c)?[jt]sx?$/.test(path) && new RegExp(rule.contentRegex, 'm').test(addedText ?? '');
    if (byPath || byContent) out.push(name);
  }
  return out;
}

/** Dirs under .claude/skills that contain a SKILL.md. */
export function listSkillDirs(root) {
  const dir = join(root, '.claude', 'skills');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() && existsSync(join(p, 'SKILL.md'));
    })
    .sort();
}

/** `metadata.scope` from SKILL.md frontmatter, e.g. "server/ only" → "server/". */
export function readScope(root, skill) {
  const p = join(root, '.claude', 'skills', skill, 'SKILL.md');
  if (!existsSync(p)) return null;
  const text = readFileSync(p, 'utf8');
  const fm = text.startsWith('---') ? text.slice(3, text.indexOf('\n---', 3)) : '';
  const m = fm.match(/^\s*scope:\s*["']?([^"'\n]+)["']?\s*$/m);
  if (!m) return null;
  const scope = m[1].trim();
  const prefix = scope.match(/^([\w.-]+\/)\s+only$/);
  return { raw: scope, prefix: prefix ? prefix[1] : null };
}

/**
 * Every skill dir must be routed (as a reviewer or review:false) so a new skill is never silently skipped.
 * Also flags rules that reach outside the skill's declared `scope`.
 */
export function checkCoverage(root, config) {
  const dirs = listSkillDirs(root);
  const routed = Object.keys(config.skills ?? {});
  const unrouted = dirs.filter((d) => !routed.includes(d));
  const missing = routed.filter((r) => !dirs.includes(r));
  const scopeMismatch = [];
  for (const name of routed) {
    const rule = config.skills[name];
    if (!rule.review) continue;
    const scope = readScope(root, name);
    if (!scope?.prefix) continue;
    const outside = (rule.include ?? []).filter((g) => !g.startsWith(scope.prefix));
    if (outside.length) scopeMismatch.push({ skill: name, scope: scope.raw, globs: outside });
  }
  return { skills: dirs, unrouted, missing, scopeMismatch };
}

/** "M2-severity-counters.md" → "severity-counters"; "pr-self-review.md" → "pr-self-review". */
export function specSlug(path) {
  return basename(path, '.md').replace(/^M\d+-/i, '').toLowerCase();
}

/**
 * True when the base already has a merge of `branch` (GitHub "Merge pull request #N from owner/<branch>" or
 * git "Merge branch '<branch>'"). New commits on such a branch are a follow-up, not the feature itself.
 */
export function branchAlreadyMerged(mergeSubjects, branch) {
  if (!branch) return false;
  const b = branch.toLowerCase();
  return String(mergeSubjects ?? '')
    .toLowerCase()
    .split('\n')
    .map((s) => s.trim())
    .some((s) => {
      const gh = s.match(/^merge pull request #\d+ from [^/\s]+\/(\S+)$/);
      return (gh && gh[1] === b) || s.startsWith(`merge branch '${b}'`);
    });
}

/**
 * Specs that belong to this change: changed in the diff, named like the branch, or named in a commit message.
 * `candidates` are repo-relative spec paths that exist in the working tree. When the branch was already merged
 * into the base (`branchMerged`), the branch name no longer selects a spec: the diff is only the follow-up, and
 * a spec review against it reports the whole merged feature as "missing".
 */
export function matchSpecs({ candidates, changedPaths, branch, commitText, branchMerged = false }) {
  const branchSlug = (branch ?? '').split('/').pop().toLowerCase();
  const commits = (commitText ?? '').toLowerCase();
  const out = [];
  for (const path of candidates) {
    const slug = specSlug(path);
    const reasons = [];
    if (changedPaths.includes(path)) reasons.push('changed in this diff');
    if (!branchMerged && slug && branchSlug && (branchSlug === slug || branchSlug.includes(slug) || slug.includes(branchSlug)) && branchSlug.length >= 4)
      reasons.push(`branch name matches "${slug}"`);
    if (slug && (commits.includes(slug) || commits.includes(basename(path).toLowerCase())))
      reasons.push('named in a commit message');
    if (reasons.length) out.push({ path, slug, reasons });
  }
  return out;
}

/** Expand spec globs against a list of repo files (tracked + untracked). */
export function specCandidates(allFiles, specGlobs) {
  return allFiles.filter((p) => specGlobs.some((g) => globToRegExp(g).test(p))).sort();
}
