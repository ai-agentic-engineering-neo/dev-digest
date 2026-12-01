#!/usr/bin/env node
// Step 1 of /pr-self-review: snapshot local changes, route files to skills, build reviewer buckets,
// match specs, render prompts. Writes run/plan.json. `--plan` prints the plan for a human and nothing else.
//
// Usage: node collect.mjs [auto|quick|full] [--plan] [--base <ref>] [--no-fetch] [--json]
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { git, repoRoot, stateDirFor, commitMessages, mergeSubjects, untrackedFiles, fileAtRef } from './lib/git.mjs';
import { matchAny } from './lib/glob.mjs';
import { takeSnapshot } from './lib/snapshot.mjs';
import { routeFile, checkCoverage, matchSpecs, specCandidates, branchAlreadyMerged } from './lib/routing.mjs';
import { insightsForBucket } from './lib/insights.mjs';
import {
  SKILL_DIR,
  paths,
  resetDir,
  ensureDir,
  readJson,
  readText,
  writeJson,
  writeText,
  loadRouting,
  moduleOf,
  safeId,
  sha256,
  fillTemplate,
  parseArgs,
} from './lib/state.mjs';

const MODES = ['auto', 'quick', 'full'];

/** File names go into prompts inside backticks: they must not be able to close them or add lines. */
export function promptSafe(p) {
  return String(p).replace(/[`\r\n\t\u0000-\u001f]/g, '?');
}

/**
 * Split one skill's files into buckets. With `splitBy: "module"` files of different modules never share a
 * bucket (each bucket keeps one module's context); within a group, a bucket closes at `maxLines` diff lines.
 */
export function chunkFiles(files, { maxLines, splitBy } = {}) {
  const groups = new Map();
  for (const f of files) {
    const key = splitBy === 'module' ? (f.module ?? '') : '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(f);
  }
  const chunks = [];
  for (const group of groups.values()) {
    let cur = [];
    let curLines = 0;
    for (const f of group) {
      const n = f.added + f.removed;
      if (cur.length && curLines + n > maxLines) {
        chunks.push(cur);
        cur = [];
        curLines = 0;
      }
      cur.push(f);
      curLines += n;
    }
    if (cur.length) chunks.push(cur);
  }
  return chunks;
}

/**
 * INSIGHTS entries for one bucket, inlined into its prompt, grouped by source file. They are read from the merge
 * base, not the working tree, so the change under review cannot write its own reviewer instructions; entries the
 * branch adds apply from the next PR on. `texts` maps repo-relative path → file text at the base.
 */
function bucketInsights(texts, bucketPaths) {
  let dropped = 0;
  const sections = [];
  for (const [rel, md] of texts) {
    const r = insightsForBucket(md, bucketPaths);
    dropped += r.dropped;
    if (r.kept.length) sections.push(`From \`${rel}\`:\n\n${r.kept.join('\n')}`);
  }
  // The prompt wraps this text in <recorded-pitfalls>; a tag inside it must not end the block early. Escape the
  // `<` of anything tag-like (any case, spaces, no `>` needed): escaping only removes `<`, so it cannot build a tag.
  return { text: sections.join('\n\n').replace(/<(\s*\/?\s*recorded-pitfalls)/gi, '&lt;$1'), dropped };
}

export function collect({ cwd = process.cwd(), mode = 'auto', baseRef, fetch = true, stateDir, routingPath } = {}) {
  if (!MODES.includes(mode)) throw new Error(`unknown mode "${mode}" (use auto, quick or full)`);
  const routing = loadRouting(routingPath);
  const cfg = routing.config;
  const root = repoRoot(cwd);
  const P = paths(stateDir ?? stateDirFor(root));
  resetDir(P.run);
  ensureDir(P.cache);

  const snap = takeSnapshot(root, cfg, { baseRef, fetch });
  const severityText = readText(join(SKILL_DIR, 'severity.md'));
  const reviewerTpl = readText(join(SKILL_DIR, 'reviewer-prompt.md'));
  const specTpl = readText(join(SKILL_DIR, 'spec-prompt.md'));

  // --- classify files -------------------------------------------------------------------------
  const files = snap.files.map((f) => {
    const addedText = f.diff.added.map((a) => a.content).join('\n');
    let category = null;
    if (f.status === 'D') category = 'deleted';
    else if (f.binary || matchAny(f.path, cfg.skip ?? [])) category = 'skipped';
    return {
      path: f.path,
      status: f.status,
      untracked: f.untracked,
      added: f.diff.added.length,
      removed: f.diff.removed,
      hash: sha256(f.diff.text).slice(0, 16),
      module: moduleOf(f.path, cfg.modules ?? []),
      category,
      skillsFull: category ? [] : routeFile(f.path, addedText, cfg, { mode: 'full' }),
      skillsQuick: category ? [] : routeFile(f.path, addedText, cfg, { mode: 'quick' }),
      _diff: f.diff.text,
    };
  });
  const changedLines = files.filter((f) => f.category !== 'skipped').reduce((n, f) => n + f.added + f.removed, 0);
  const resolved = mode === 'auto' ? (changedLines <= cfg.autoQuickMaxLines ? 'quick' : 'full') : mode;
  for (const f of files) {
    f.skills = resolved === 'quick' ? f.skillsQuick : f.skillsFull;
    if (!f.category) f.category = f.skills.length ? 'reviewed' : 'not-reviewed';
  }

  const packages = [...new Set(files.filter((f) => f.module && matchAny(f.path, cfg.packageTriggers ?? [])).map((f) => f.module))].sort();
  const schemaChanged = files.some((f) => matchAny(f.path, cfg.schemaFiles ?? []));

  // Full diff of everything that is not skipped: input for the spec reviewer and the verifiers.
  const fullDiffPath = join(P.diffs, '_full.diff');
  const fullDiff = files.filter((f) => f.category !== 'skipped').map((f) => f._diff).join('');
  writeText(fullDiffPath, fullDiff);

  // --- reviewer buckets -----------------------------------------------------------------------
  const buckets = [];
  for (const skill of Object.keys(cfg.skills ?? {})) {
    const own = files.filter((f) => f.skills.includes(skill));
    if (!own.length) continue;
    const rule = cfg.skills[skill];
    const chunks = chunkFiles(own, { maxLines: rule.bucketMaxDiffLines ?? cfg.bucketMaxDiffLines, splitBy: rule.splitBy });

    const skillDir = join(root, '.claude', 'skills', skill);
    const skillPath = join(skillDir, 'SKILL.md');
    const examplesPath = join(skillDir, 'examples.md');
    const skillText = readText(skillPath);
    const examplesText = readText(examplesPath);

    chunks.forEach((chunk, i) => {
      const id = `${skill}#${i + 1}`;
      const sid = safeId(id);
      const diffText = chunk.map((f) => f._diff).join('');
      const diffPath = join(P.diffs, `${sid}.diff`);
      writeText(diffPath, diffText);

      const mods = [...new Set(chunk.map((f) => f.module).filter(Boolean))].sort();
      const insightTexts = [...mods.map((m) => `${m}/INSIGHTS.md`), 'INSIGHTS.md']
        .map((rel) => [rel, fileAtRef(root, snap.base.mergeBase, rel)])
        .filter(([, md]) => md !== null);
      const insights = insightTexts.map(([rel]) => join(root, rel));
      const { text: insightsText, dropped: insightsDropped } = bucketInsights(insightTexts, chunk.map((f) => f.path));

      const cacheKey = sha256(skillText, examplesText, severityText, reviewerTpl, insightsText, diffText);
      const cachePath = join(P.cache, `review-${cacheKey}.json`);
      const cachedOut = readJson(cachePath);
      const outputPath = join(P.reviews, `${sid}.json`);
      const promptPath = join(P.prompts, `${sid}.md`);

      writeText(
        promptPath,
        fillTemplate(reviewerTpl, {
          REPO_ROOT: root,
          SKILL_NAME: skill,
          BUCKET_ID: id,
          SKILL_PATH: skillPath,
          EXTRA_SKILL_FILES: examplesText ? ` and its examples: \`${examplesPath}\`` : '',
          SEVERITY_PATH: join(SKILL_DIR, 'severity.md'),
          INSIGHTS: insightsText || '(none recorded for these files)',
          BASE: `${snap.base.ref} @ ${snap.base.mergeBase.slice(0, 7)}`,
          DIFF_PATH: diffPath,
          FILES: chunk.map((f) => `   - \`${promptSafe(f.path)}\`${f.untracked ? ' (new, untracked)' : ''}`).join('\n'),
          OUTPUT_PATH: outputPath,
        }),
      );

      buckets.push({
        id,
        skill,
        files: chunk.map((f) => f.path),
        diffLines: chunk.reduce((n, f) => n + f.added + f.removed, 0),
        approxTokens: Math.round((diffText.length + skillText.length + examplesText.length + insightsText.length) / 4),
        skillPath: existsSync(skillPath) ? skillPath : null,
        model: rule.model ?? null,
        insights,
        insightsDropped,
        diffPath,
        promptPath,
        outputPath,
        cacheKey,
        cachePath,
        cached: Boolean(cachedOut && cachedOut.status === 'ok'),
      });
    });
  }

  // --- specs: matched in every mode (shown by --plan), reviewed in full mode only ---------------
  const tracked = (git(['ls-files', '-z'], { cwd: root }) ?? '').split('\0').filter(Boolean);
  const allFiles = [...new Set([...tracked, ...untrackedFiles(root)])];
  const specMatches = matchSpecs({
    candidates: specCandidates(allFiles, cfg.specs ?? []).filter((p) => existsSync(join(root, p))),
    changedPaths: files.map((f) => f.path),
    branch: snap.branch,
    commitText: commitMessages(root, snap.base.mergeBase),
    branchMerged: branchAlreadyMerged(mergeSubjects(root, snap.base.ref), snap.branch),
  });
  let specs = [];
  if (resolved === 'full') {
    specs = specMatches.map((s) => {
      const sid = safeId(`spec-${s.path.replace(/\.md$/, '')}`);
      const specPath = join(root, s.path);
      const cacheKey = sha256(readText(specPath), specTpl, fullDiff);
      const cachePath = join(P.cache, `spec-${cacheKey}.json`);
      const outputPath = join(P.specs, `${sid}.json`);
      const promptPath = join(P.prompts, `${sid}.md`);
      writeText(
        promptPath,
        fillTemplate(specTpl, {
          REPO_ROOT: root,
          SPEC_PATH: promptSafe(specPath),
          SPEC_REL: promptSafe(s.path),
          SPEC_REASONS: promptSafe(s.reasons.join('; ')),
          BASE: `${snap.base.ref} @ ${snap.base.mergeBase.slice(0, 7)}`,
          DIFF_PATH: fullDiffPath,
          FILES: files.filter((f) => f.category !== 'skipped').map((f) => `  - \`${promptSafe(f.path)}\``).join('\n'),
          OUTPUT_PATH: outputPath,
        }),
      );
      const cachedOut = readJson(cachePath);
      return {
        ...s,
        id: sid,
        model: cfg.specModel ?? null,
        promptPath,
        outputPath,
        cacheKey,
        cachePath,
        cached: Boolean(cachedOut && cachedOut.status === 'ok'),
      };
    });
  }

  const plan = {
    version: 1,
    generatedAt: new Date().toISOString(),
    repoRoot: root,
    stateDir: P.stateDir,
    skillDir: SKILL_DIR,
    routingHash: routing.hash,
    base: snap.base,
    branch: snap.branch,
    headSha: snap.headSha,
    diffHash: snap.diffHash,
    dirtyTracked: snap.dirtyTracked,
    mode: { requested: mode, resolved },
    changedLines,
    files: files.map(({ _diff, skillsFull, skillsQuick, ...rest }) => rest),
    packages,
    schemaChanged,
    fullDiffPath,
    buckets,
    specs,
    specMatches,
    coverage: checkCoverage(root, cfg),
    maxParallelAgents: cfg.maxParallelAgents,
    warnings: [...snap.base.warnings],
  };
  if (plan.coverage.missing.length) plan.warnings.push(`routed skills without a dir: ${plan.coverage.missing.join(', ')}`);
  for (const m of plan.coverage.scopeMismatch)
    plan.warnings.push(`skill ${m.skill} (scope "${m.scope}") is routed to ${m.globs.join(', ')}`);
  writeJson(P.plan, plan);
  return plan;
}

export function formatPlan(plan, { dryRun = false } = {}) {
  const out = [];
  const b = plan.base;
  out.push(
    `pr-self-review ${dryRun ? 'plan (dry run, nothing executed)' : 'plan'} · mode ${plan.mode.resolved}` +
      (plan.mode.requested === 'auto' ? ` (auto, ${plan.changedLines} changed lines)` : ''),
  );
  out.push(`base ${b.ref} @ ${b.mergeBase.slice(0, 7)} · branch ${plan.branch} · HEAD ${plan.headSha.slice(0, 7)}`);
  for (const w of plan.warnings) out.push(`! ${w}`);
  if (plan.coverage.unrouted.length)
    out.push(`✖ new skill(s) not routed: ${plan.coverage.unrouted.join(', ')} → add them to routing.json (as a reviewer or "review": false)`);
  if (!plan.files.length) {
    out.push('No changes vs base. Nothing to review.');
    return out.join('\n');
  }

  out.push('', 'Files → skills:');
  for (const f of plan.files.filter((x) => x.category === 'reviewed'))
    out.push(`  ${f.status} ${f.path}${f.untracked ? ' [untracked]' : ''}  → ${f.skills.join(', ')}`);
  for (const cat of ['not-reviewed', 'skipped', 'deleted']) {
    const group = plan.files.filter((x) => x.category === cat);
    if (group.length) out.push(`  (${cat}, ${group.length}): ${groupByDir(group.map((x) => x.path))}`);
  }

  out.push('', `Deterministic checks for packages: ${plan.packages.join(', ') || '(none)'}${plan.schemaChanged ? ' + migration check' : ''}`);

  const todo = plan.buckets.filter((x) => !x.cached);
  out.push('', `Reviewer subagents: ${todo.length} to run, ${plan.buckets.length - todo.length} cached`);
  for (const x of plan.buckets) {
    out.push(
      `  ${x.cached ? '✓ cached ' : '• '}${x.id}  files=${x.files.length} lines=${x.diffLines} ~${Math.round(x.approxTokens / 1000)}k tokens` +
        (x.model ? ` model=${x.model}` : '') +
        (dryRun ? '' : `\n      prompt: ${x.promptPath}\n      output: ${x.outputPath}`),
    );
  }

  out.push('');
  if (!plan.specMatches.length) out.push('Spec review: no spec found');
  else if (plan.mode.resolved !== 'full')
    out.push(`Spec review (runs in full mode only): ${plan.specMatches.map((s) => `${s.path} (${s.reasons.join('; ')})`).join(', ')}`);
  else {
    out.push('Spec review:');
    for (const s of plan.specs)
      out.push(
        `  ${s.cached ? '✓ cached ' : '• '}${s.path} (${s.reasons.join('; ')})` +
          (dryRun ? '' : `\n      prompt: ${s.promptPath}\n      output: ${s.outputPath}`),
      );
  }

  const insights = [...new Set(plan.buckets.flatMap((x) => x.insights))];
  out.push('', `INSIGHTS attached: ${insights.map((p) => p.replace(`${plan.repoRoot}/`, '')).join(', ') || '(none)'}`);
  if (!dryRun) out.push('', `plan: ${join(plan.stateDir, 'run', 'plan.json')}`);
  return out.join('\n');
}

/** "a/b/x.md, a/b/y.md, c.md" → "a/b/ (2), c.md": keeps long file lists readable. */
export function groupByDir(paths) {
  if (paths.length <= 6) return paths.join(', ');
  const counts = new Map();
  for (const p of paths) {
    const i = p.lastIndexOf('/');
    const key = i === -1 ? p : `${p.slice(0, i + 1)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([k, n]) => (n > 1 ? `${k} (${n})` : k.endsWith('/') ? paths.find((p) => p.startsWith(k)) : k)).join(', ');
}

function main() {
  const args = parseArgs(process.argv.slice(2), ['plan', 'no-fetch', 'json']);
  const mode = args.mode ?? args._[0] ?? 'auto';
  try {
    const plan = collect({ mode, baseRef: args.base, fetch: !args['no-fetch'] });
    console.log(args.json ? JSON.stringify(plan, null, 2) : formatPlan(plan, { dryRun: Boolean(args.plan) }));
    process.exit(plan.coverage.unrouted.length ? 3 : 0);
  } catch (err) {
    console.error(`pr-self-review collect: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
