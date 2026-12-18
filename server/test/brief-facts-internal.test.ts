import { describe, it, expect } from 'vitest';
import type { BlastRadius, SmartDiffRole } from '@devdigest/shared';
import { parseHunkRanges } from '../src/modules/brief/domain/hunks.js';
import { buildFacts } from '../src/modules/brief/domain/facts.js';
import { parseDependencyFacts } from '../src/modules/brief/domain/signals.js';

const blast: BlastRadius = {
  changed_symbols: [],
  downstream: [],
  summary: '',
  head_sha: 'h',
  index_sha: null,
  indexed_at: null,
  degraded: false,
  reason: null,
  stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
  truncated: false,
};
const pr = {
  id: 'p', workspaceId: 'w', repoId: 'r', number: 1, title: 't', author: 'a', body: null,
  branch: 'b', base: 'm', headSha: 'h', filesHeadSha: 'h', additions: 0, deletions: 0, filesCount: 0,
};

describe('brief facts internals', () => {
  it('numbers hunk ids by kept index; header without count means 1 line', () => {
    const { hunks } = parseHunkRanges('@@ -1 +1 @@\n+a\n@@ -3,0 +4,0 @@\n@@ -9 +9,2 @@\n', 2);
    expect(hunks.map((h) => h.id)).toEqual(['hunk:2.0', 'hunk:2.1']);
    expect(hunks[0]!.newLines).toBe(1);
  });

  it('breaks ties by churn then path, independent of input order', () => {
    const f = (path: string) => ({ path, additions: 2, deletions: 2, patch: null });
    const roles = new Map<string, SmartDiffRole>();
    const a = buildFacts({ pr, files: [f('b'), f('a')], roles, tooBig: false, intent: null, blast, findings: null, reviewForHead: false, docPaths: null });
    expect(a.facts.files.map((x) => [x.id, x.path])).toEqual([['file:0', 'a'], ['file:1', 'b']]);
  });

  it('ignores hostile dependency names and non-dependency keys', () => {
    const patch = '@@ -1,1 +1,5 @@\n {\n+  "name": "x",\n+  "a".repeat": "1",\n+  "../evil": "1",\n+  "ok-pkg": "1",\n';
    expect(parseDependencyFacts('package.json', patch, 0).map((d) => d.name)).toEqual(['ok-pkg']);
  });

  it('parses an adversarial 1 MB patch quickly', () => {
    const patch = '@@ -1,1 +1,1 @@\n' + '+'.repeat(1_000_000) + '\n@@ ' + '1'.repeat(200_000);
    const t = performance.now();
    parseHunkRanges(patch, 0);
    parseDependencyFacts('package.json', patch, 0);
    expect(performance.now() - t).toBeLessThan(200);
  });
});
