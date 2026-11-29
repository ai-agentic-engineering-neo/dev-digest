// The gate's view of the repo: what HEAD carries, what of it was reviewed, and the verdict for one action.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SKILL_DIR, addedByFile, assessCoverage, blockingRouting, changedLineCount, gateDecision, headFiles,
  readJson, resolveBase, skillsForFile, statePaths,
} from './lib.mjs';
import { headTree, runChecks } from './checks.mjs';

export function evaluate(root, action, config) {
  const routing = JSON.parse(readFileSync(join(SKILL_DIR, 'references', 'routing.json'), 'utf8'));
  const blockingOnly = blockingRouting(routing);
  const paths = statePaths(root);
  const state = readJson(paths.lastRun, {});
  const waivers = readJson(paths.waivers, []);
  // Always the configured base: a review run with another --base must not shrink what the gate looks at.
  const base = resolveBase(root, config.base);
  const files = headFiles(root, base);
  const byFile = addedByFile(root, base);
  const added = (f) => byFile.get(f.path) ?? '';
  const routed = files.map((f) => ({ ...f, skills: skillsForFile(blockingOnly, f, () => added(f)) }));
  const { checks, findings } = runChecks({ root, base, files, tree: headTree(root, added), routing });
  const coverage = assessCoverage({
    files: routed, cache: state.cache, blocking: state.blocking, waivers,
    lines: (f, fromBlob) => changedLineCount(root, base, f, fromBlob), smallChange: config.smallChange,
  });
  return gateDecision({ action, checks, checkFindings: findings, waivers, coverage });
}
