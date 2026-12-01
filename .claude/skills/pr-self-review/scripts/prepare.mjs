#!/usr/bin/env node
/**
 * pr-self-review, step 1: collect the branch's changes, route files to review skills, run the
 * deterministic checks, render one reviewer prompt per (skill, file chunk).
 *
 * Usage (from anywhere inside the repo):
 *   node .claude/skills/pr-self-review/scripts/prepare.mjs [--base origin/main] [--quick] [--deep] [--typecheck] [--no-cache]
 *
 *   --base <ref>   compare against merge-base(HEAD, ref); default from config.json
 *   --quick        deterministic checks only, no reviewers
 *   --deep         also run the non-blocking reviewers (routing.json skills without `"tier": "blocking"`)
 *   --typecheck    also run `typecheck` of every touched package (slow)
 *   --no-cache     re-review every file even if unchanged since the last run
 *   --model <m>    run every reviewer and verifier on this model (haiku|sonnet|opus), e.g. a cheap test run
 *
 * Writes .claude/pr-self-review/run/plan.json and run/prompts/*.md.
 * Exit 0 = plan written; 2 = could not run (not a repo, base not found…).
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  SKILL_DIR, addedLines, changedFiles, fileHash, fingerprint, headSha, isDirty, loadConfig,
  readJson, repoRoot, resolveBase, skillVersion, skillsForFile, statePaths, writeJson,
} from './lib.mjs';
import { runChecks, workingTree } from './checks.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

let root;
try { root = repoRoot(); } catch { console.error('prepare: not inside a git repository.'); process.exit(2); }

const config = loadConfig();
const routing = readJson(join(SKILL_DIR, 'references', 'routing.json'));
const paths = statePaths(root);
const baseRef = opt('--base') ?? config.base;
const quick = flag('--quick');
const deep = flag('--deep');
const useCache = !flag('--no-cache');
const modelOverride = opt('--model');
if (modelOverride && !['haiku', 'sonnet', 'opus'].includes(modelOverride)) { console.error('prepare: --model must be haiku, sonnet or opus'); process.exit(2); }

let base;
try { base = resolveBase(root, baseRef); } catch (e) { console.error(`prepare: ${e.message}`); process.exit(2); }

// Fresh run directory; last-run.json (the cache and the gate's verdict) is kept.
rmSync(paths.runDir, { recursive: true, force: true });
for (const d of [paths.findingsDir, paths.verifyDir, paths.promptsDir]) mkdirSync(d, { recursive: true });

const files = changedFiles(root, base);
const head = headSha(root);
const dirty = isDirty(root);
const fp = fingerprint(root, base, files);
const warnings = [];

// ---------- routing ----------
const addedCache = new Map();
const getAddedFor = (f) => () => {
  if (!addedCache.has(f.path)) addedCache.set(f.path, addedLines(root, base, f));
  return addedCache.get(f.path);
};
const fileInfo = files.map((f) => {
  const skills = skillsForFile(routing, f, getAddedFor(f));
  return { ...f, hash: fileHash(root, f.path), skills };
});

// Every skill folder must be routed or explicitly listed as not a reviewer.
const skillsRoot = join(root, '.claude', 'skills');
const known = new Set([...Object.keys(routing.skills), ...routing.notReviewers]);
for (const name of existsSync(skillsRoot) ? readdirSync(skillsRoot) : []) {
  if (existsSync(join(skillsRoot, name, 'SKILL.md')) && !known.has(name)) {
    warnings.push(`unrouted skill "${name}": add it to references/routing.json (skills or notReviewers)`);
  }
}
for (const skill of Object.keys(routing.skills)) {
  if (!existsSync(join(skillsRoot, skill, 'SKILL.md'))) warnings.push(`routing.json names "${skill}" but .claude/skills/${skill}/SKILL.md does not exist`);
}

// ---------- groups + cache ----------
const last = readJson(paths.lastRun, {});
const cache = last.cache ?? {};
const groups = [];
const cachedFindings = [];
const bySkill = new Map();
for (const f of fileInfo) for (const s of f.skills) {
  if (!bySkill.has(s)) bySkill.set(s, []);
  bySkill.get(s).push(f);
}
// Blocking skills of one `area` share a reviewer; each deep skill has its own and runs only with --deep.
const areas = new Map();
const skipped = [];
for (const [skill, list] of [...bySkill.entries()].sort()) {
  const def = routing.skills[skill];
  const version = skillVersion(root, skill);
  const entry = cache[skill];
  const fresh = [];
  for (const f of list) {
    const hit = entry?.files?.[f.path];
    const reuse = useCache && hit?.hash === f.hash && (hit.version ?? entry.version) === version;
    if (reuse) cachedFindings.push(...hit.findings.filter((x) => x.source !== 'check').map((x) => ({ ...x, cached: true })));
    else fresh.push(f.path);
  }
  const cachedCount = list.length - fresh.length;
  if (cachedCount) warnings.push(`${skill}: ${cachedCount} file(s) unchanged since last run, findings reused`);
  if (!fresh.length) continue;
  if (def.tier !== 'blocking' && !deep) { skipped.push({ skill, files: fresh.length }); continue; }
  const area = def.tier === 'blocking' ? def.area ?? skill : skill;
  if (!areas.has(area)) areas.set(area, []);
  areas.get(area).push({ skill, version, files: new Set(fresh), model: modelOverride ?? def.model ?? config.models.review });
}
const RANK = ['haiku', 'sonnet', 'opus'];
for (const [area, members] of areas) {
  const all = [...new Set(members.flatMap((m) => [...m.files]))].sort();
  const chunk = config.maxFilesPerAgent;
  for (let i = 0; i < all.length; i += chunk) {
    const files = all.slice(i, i + chunk);
    const here = members.map((m) => ({ ...m, files: files.filter((p) => m.files.has(p)) })).filter((m) => m.files.length);
    const id = `${area}-${i / chunk + 1}`;
    groups.push({
      id, area, files,
      skills: here.map((m) => m.skill),
      versions: Object.fromEntries(here.map((m) => [m.skill, m.version])),
      coverage: Object.fromEntries(here.map((m) => [m.skill, m.files])),
      model: here.map((m) => m.model).sort((x, y) => RANK.indexOf(y) - RANK.indexOf(x))[0],
      promptPath: join(paths.promptsDir, `${id}.md`),
      findingsPath: join(paths.findingsDir, `${id}.json`),
      status: quick ? 'skipped' : 'pending',
    });
  }
}

// ---------- deterministic checks ----------
const { checks, findings: checkFindings } = runChecks({
  root, base, files: fileInfo, tree: workingTree(root, (f) => getAddedFor(f)()), routing, typecheck: flag('--typecheck'),
});

// ---------- prompts ----------
const template = readFileSync(join(SKILL_DIR, 'references', 'reviewer-prompt.md'), 'utf8');
for (const g of groups) {
  const text = template
    .replaceAll('{{GROUP_ID}}', g.id)
    .replaceAll('{{SKILLS}}', g.skills.map((k) => `\`${k}\``).join(', '))
    .replaceAll('{{SKILL_LIST}}', g.skills.map((k) => `- \`${k}\`: \`.claude/skills/${k}/SKILL.md\`, applies to: ${g.coverage[k].map((p) => `\`${p}\``).join(', ')}`).join('\n'))
    .replaceAll('{{BASE}}', base)
    .replaceAll('{{FILES}}', g.files.map((p) => `- \`${p}\``).join('\n'))
    .replaceAll('{{FILE_ARGS}}', g.files.map((p) => `'${p}'`).join(' '))
    .replaceAll('{{OUTPUT}}', g.findingsPath)
    .replaceAll('{{SEVERITY_PATH}}', join(SKILL_DIR, 'references', 'severity.md'))
    .replaceAll('{{SCHEMA_PATH}}', join(SKILL_DIR, 'references', 'finding.schema.json'));
  writeFileSync(g.promptPath, text);
}

const plan = {
  createdAt: new Date().toISOString(), mode: config.mode, quick, deep, skipped, modelOverride: modelOverride ?? null,
  verifyModel: modelOverride ?? config.models.verify, baseRef, base, head, dirty, fingerprint: fp,
  files: fileInfo.map(({ path, status, oldPath, hash, skills }) => ({ path, status, oldPath, hash, skills })),
  groups, cachedFindings, checks, checkFindings, warnings,
};
writeJson(paths.plan, plan);

// ---------- summary ----------
const reviewable = fileInfo.filter((f) => f.skills.length);
console.log(`pr-self-review: base ${baseRef} (${base.slice(0, 8)}), HEAD ${head.slice(0, 8)}${dirty ? ' + uncommitted changes' : ''}`);
console.log(`files changed: ${fileInfo.length}, routed to skills: ${reviewable.length}, not reviewed by any skill: ${fileInfo.length - reviewable.length}`);
console.log('checks: ' + checks.map((c) => `${c.name}=${c.status}`).join(', '));
if (checkFindings.length) checkFindings.forEach((f) => console.log(`  [${f.severity}] ${f.rule} ${f.file}:${f.line} — ${f.title}`));
if (quick) console.log('quick mode: skill reviewers skipped.');
else if (groups.length) {
  console.log(`reviewer groups to run (${groups.length}):`);
  groups.forEach((g) => console.log(`  ${g.id} [model ${g.model}]: ${g.files.length} file(s) → prompt ${g.promptPath}`));
} else console.log('no reviewer groups to run.');
if (!quick && skipped.length) console.log(`not run (add --deep): ${skipped.map((x) => `${x.skill} (${x.files} file(s))`).join(', ')}`);
if (cachedFindings.length) console.log(`cached findings reused: ${cachedFindings.length}`);
warnings.forEach((w) => console.log(`warning: ${w}`));
console.log(`plan: ${paths.plan}`);
