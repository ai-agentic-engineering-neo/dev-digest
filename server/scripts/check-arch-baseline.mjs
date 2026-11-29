#!/usr/bin/env node
/**
 * Ratchet for the onion-architecture baseline (OA-T2). The baseline
 * (.dependency-cruiser-known-violations.json) may only SHRINK:
 *
 *  1. No stale entries: every baselined violation must still exist. When you
 *     fix one, you must remove it (regenerate the baseline) in the same PR, so
 *     the fixed import can't silently come back later.
 *  2. No new entries vs the base branch: a PR may not add to the baseline to
 *     swallow a new violation. Fix the import instead.
 *
 * Usage (inside server/):
 *   pnpm exec depcruise src ../reviewer-core/src --config .dependency-cruiser.cjs \
 *     --output-type json > /tmp/arch.json
 *   node scripts/check-arch-baseline.mjs /tmp/arch.json [--base origin/main]
 *
 * `--base <ref>` (or ARCH_BASE_REF) enables check 2 via `git show <ref>:server/<baseline>`;
 * `--base-file <path>` compares against a baseline file on disk instead.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const BASELINE = '.dependency-cruiser-known-violations.json';

const args = process.argv.slice(2);
const flagValues = new Set(
  ['--base', '--base-file'].filter((f) => args.includes(f)).map((f) => args[args.indexOf(f) + 1]),
);
const reportPath = args.find((a) => !a.startsWith('--') && !flagValues.has(a));
const baseIdx = args.indexOf('--base');
const baseRef = baseIdx >= 0 ? args[baseIdx + 1] : process.env.ARCH_BASE_REF;
const baseFileIdx = args.indexOf('--base-file');
const baseFile = baseFileIdx >= 0 ? args[baseFileIdx + 1] : undefined;
if (!reportPath) {
  console.error('usage: check-arch-baseline.mjs <depcruise-json-report> [--base <git-ref> | --base-file <path>]');
  process.exit(2);
}

const key = (v) => `${v.rule?.name} | ${v.from} -> ${v.to}`;
const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
const report = JSON.parse(readFileSync(reportPath, 'utf8'));
const current = new Set((report.summary?.violations ?? []).map(key));

let failed = false;

// 1. stale entries
const stale = baseline.map(key).filter((k) => !current.has(k));
if (stale.length > 0) {
  failed = true;
  console.error(`✗ ${stale.length} baselined violation(s) no longer occur. Nice, now drop them from the baseline:`);
  for (const k of stale) console.error(`    ${k}`);
  console.error(
    '  Regenerate: pnpm exec depcruise-baseline src ../reviewer-core/src --config .dependency-cruiser.cjs --output-to ' +
      BASELINE,
  );
}

// 2. growth vs the base branch
if (baseRef || baseFile) {
  const label = baseFile ?? baseRef;
  let baseBaseline = null;
  try {
    baseBaseline = JSON.parse(
      baseFile
        ? readFileSync(baseFile, 'utf8')
        : execFileSync('git', ['show', `${baseRef}:server/${BASELINE}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
    );
  } catch {
    console.log(`• ${label} has no baseline yet; skipping the growth check.`);
  }
  if (baseBaseline) {
    const before = new Set(baseBaseline.map(key));
    const added = baseline.map(key).filter((k) => !before.has(k));
    if (added.length > 0) {
      failed = true;
      console.error(`✗ the baseline grew by ${added.length} entr${added.length === 1 ? 'y' : 'ies'} vs ${label}. Fix the import instead of baselining it:`);
      for (const k of added) console.error(`    ${k}`);
    } else {
      console.log(`✓ baseline did not grow vs ${label} (${before.size} → ${baseline.length}).`);
    }
  }
}

if (failed) process.exit(1);
console.log(`✓ architecture baseline ok: ${baseline.length} known legacy violation(s), none stale.`);
