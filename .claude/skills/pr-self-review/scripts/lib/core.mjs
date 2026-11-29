// merge → (verifiers) → finalize, plus the freshness check the hook and the GitHub status rely on.
import { readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { takeSnapshot } from './snapshot.mjs';
import { headSha as gitHead } from './git.mjs';
import {
  RESULT_VERSION,
  SKILL_DIR,
  paths,
  readJson,
  readText,
  writeJson,
  writeText,
  safeId,
  sha256,
  fillTemplate,
} from './state.mjs';
import { findingId, validateReview, specFindings, dedupe, applyWaivers, countFindings, verdictFor } from './findings.mjs';
import { renderReport, renderSummary } from './render.mjs';

/** Reviewer text goes inside <untrusted> in the verifier prompt: it must not be able to close that block. */
export function untrusted(s) {
  return String(s ?? '').replace(/<\/?\s*untrusted\s*>/gi, (m) => m.replace('<', '&lt;').replace('>', '&gt;'));
}

/** Collect reviewer, spec and deterministic findings into run/merged.json; render verifier prompts. */
export function merge(P, { failFast = false } = {}) {
  const plan = readJson(P.plan);
  if (!plan) throw new Error('no run/plan.json: run collect.mjs first');
  const checks = readJson(P.checks);
  if (!checks) throw new Error('no run/checks.json: run checks.mjs first');

  const incomplete = [];
  const all = [];

  for (const f of checks.findings) all.push({ ...f, id: findingId(f) });

  if (!failFast) {
    for (const b of plan.buckets) {
      const src = b.cached ? b.cachePath : b.outputPath;
      const { ok, error, review } = validateReview(readJson(src), { skill: b.skill });
      if (!review) {
        incomplete.push({ id: b.id, error: `no valid reviewer output at ${src} (${error})` });
        continue;
      }
      if (!ok) incomplete.push({ id: b.id, error });
      else if (!b.cached) writeJson(b.cachePath, review);
      for (const f of review.findings) {
        const x = { ...f, source: 'llm', skill: b.skill, bucket: b.id };
        all.push({ ...x, id: findingId(x) });
      }
    }
  }

  const specResults = [];
  if (!failFast) {
    for (const s of plan.specs) {
      const src = s.cached ? s.cachePath : s.outputPath;
      const json = readJson(src);
      if (!json || !Array.isArray(json.criteria)) {
        incomplete.push({ id: `spec ${s.path}`, error: `no valid spec output at ${src}` });
        continue;
      }
      if (!s.cached && json.status !== 'error') writeJson(s.cachePath, json);
      const r = { ...json, spec: s.path };
      specResults.push(r);
      for (const f of specFindings(r)) all.push({ ...f, id: findingId(f) });
    }
  }

  const findings = dedupe(all);

  // Independent verification of every LLM CRITICAL (full mode only).
  const toVerify = [];
  if (!failFast && plan.mode.resolved === 'full') {
    const tpl = readText(join(SKILL_DIR, 'verifier-prompt.md'));
    for (const f of findings.filter((x) => x.source === 'llm' && x.severity === 'CRITICAL')) {
      // f.file comes from an LLM: read it only if it is a regular, reasonably sized file inside the repo.
      const abs = resolve(plan.repoRoot, f.file);
      let fileText = '';
      try {
        const st = statSync(abs);
        if (abs.startsWith(plan.repoRoot + sep) && st.isFile() && st.size <= 2 * 1024 * 1024) fileText = readFileSync(abs, 'utf8');
      } catch {
        /* missing file → empty */
      }
      const cacheKey = sha256(f.id, fileText, tpl);
      const cachePath = join(P.cache, `verify-${cacheKey}.json`);
      const sid = safeId(`verify-${f.id}`);
      const outputPath = join(P.verify, `${sid}.json`);
      const promptPath = join(P.prompts, `${sid}.md`);
      writeText(
        promptPath,
        fillTemplate(tpl, {
          REPO_ROOT: plan.repoRoot,
          TITLE: untrusted(f.title),
          RULE: untrusted(f.rule),
          SKILL_NAME: f.skill,
          SKILL_PATH: join(plan.repoRoot, '.claude', 'skills', f.skill, 'SKILL.md'),
          FILE: untrusted(f.file),
          LINE: f.line ?? '?',
          EVIDENCE: untrusted(f.evidence),
          DIFF_PATH: plan.fullDiffPath,
          SEVERITY_PATH: join(SKILL_DIR, 'severity.md'),
          OUTPUT_PATH: outputPath,
          FINDING_ID: f.id,
        }),
      );
      toVerify.push({ id: f.id, promptPath, outputPath, cachePath, cached: Boolean(readJson(cachePath)?.verdict) });
    }
  }

  const merged = { version: 1, diffHash: plan.diffHash, failFast, findings, specResults, incomplete, toVerify };
  writeJson(P.merged, merged);
  return merged;
}

/** Apply verifications and waivers, decide the verdict, write result.json, report.md, pr-summary.md. */
export function finalize(P) {
  const plan = readJson(P.plan);
  const checks = readJson(P.checks);
  const merged = readJson(P.merged);
  if (!plan || !checks || !merged) throw new Error('missing plan/checks/merged in run/: run collect, checks and merge first');

  const verifications = new Map();
  for (const v of merged.toVerify) {
    const json = readJson(v.cached ? v.cachePath : v.outputPath);
    if (json && (json.verdict === 'CONFIRMED' || json.verdict === 'REJECTED')) {
      verifications.set(v.id, json);
      if (!v.cached) writeJson(v.cachePath, json);
    }
  }

  let findings = merged.findings.map((f) => {
    if (!merged.toVerify.some((v) => v.id === f.id)) return f;
    const v = verifications.get(f.id);
    if (!v) return { ...f, note: 'not verified (verifier output missing); kept as CRITICAL' };
    if (v.verdict === 'CONFIRMED') return { ...f, verification: v };
    const sev = v.suggestedSeverity && v.suggestedSeverity !== 'CRITICAL' ? v.suggestedSeverity : 'WARNING';
    return { ...f, severity: sev, verification: v, note: `downgraded from CRITICAL by the verifier` };
  });

  const waivers = readJson(P.waivers, { waivers: [] }).waivers ?? [];
  findings = applyWaivers(findings, waivers);
  const counts = countFindings(findings);
  const verdict = verdictFor(counts, merged.incomplete);

  const result = {
    version: RESULT_VERSION,
    verdict,
    mode: plan.mode.resolved,
    failFast: merged.failFast,
    base: { ref: plan.base.ref, mergeBase: plan.base.mergeBase },
    branch: plan.branch,
    headSha: plan.headSha,
    diffHash: plan.diffHash,
    fileHashes: Object.fromEntries(plan.files.map((f) => [f.path, f.hash])),
    routingHash: plan.routingHash,
    dirtyAtReview: plan.dirtyTracked,
    counts,
    findings,
    specResults: merged.specResults,
    incomplete: merged.incomplete,
    checks: checks.checks,
    notReviewed: plan.files.filter((f) => f.category === 'not-reviewed').map((f) => f.path),
    reviewedAt: new Date().toISOString(),
  };
  writeJson(P.result, result);
  writeText(P.report, renderReport(result));
  writeText(P.summary, renderSummary(result));
  return result;
}

/**
 * Is the last result still valid for what a PR would contain right now?
 * Used by the PreToolUse hook (gh pr create/merge) and before posting a GitHub status.
 */
export function freshness(root, routing, { result, requireFull = true, requirePass = true } = {}) {
  const reasons = [];
  if (!result) return { ok: false, reasons: ['no review found'] };
  if (result.version !== RESULT_VERSION) return { ok: false, reasons: ['review was made by an older version of the skill'] };
  if (requireFull && result.mode !== 'full') reasons.push(`last review ran in ${result.mode} mode; a PR needs a full review`);
  if (requirePass && result.verdict !== 'PASS') {
    const c = result.counts ?? {};
    reasons.push(result.verdict === 'BLOCK' ? `BLOCK: ${c.critical} unwaived critical finding(s)` : `INCOMPLETE: ${(result.incomplete ?? []).map((i) => i.id).join(', ')}`);
  }
  const head = gitHead(root);
  if (head !== result.headSha) reasons.push(`new commits since the review (reviewed ${result.headSha.slice(0, 7)}, HEAD ${head.slice(0, 7)})`);
  if (routing.hash !== result.routingHash) reasons.push('routing.json changed since the review');

  let snap;
  try {
    snap = takeSnapshot(root, routing.config, { baseRef: result.base.mergeBase, fetch: false });
  } catch (err) {
    return { ok: false, reasons: [...reasons, `could not read changes: ${err.message}`] };
  }
  if (snap.diffHash !== result.diffHash) {
    const now = Object.fromEntries(snap.files.map((f) => [f.path, sha256(f.diff.text).slice(0, 16)]));
    const changed = [...new Set([...Object.keys(now), ...Object.keys(result.fileHashes ?? {})])].filter((p) => now[p] !== result.fileHashes?.[p]);
    reasons.push(`stale: ${changed.length} file(s) changed since the review (${changed.slice(0, 5).join(', ')}${changed.length > 5 ? ', …' : ''})`);
  }
  if (snap.dirtyTracked.length)
    reasons.push(`uncommitted changes in tracked files would not be in the PR: ${snap.dirtyTracked.slice(0, 5).join(', ')}`);
  return { ok: reasons.length === 0, reasons };
}

export { paths };
