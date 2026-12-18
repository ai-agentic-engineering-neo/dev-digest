import { describe, it, expect } from 'vitest';
import type { BlastRadius, SmartDiffRole } from '@devdigest/shared';
import { parseHunkRanges } from '../src/modules/brief/domain/hunks.js';
import { buildFacts, isExcludedPath } from '../src/modules/brief/domain/facts.js';
import { deriveSignals, parseDependencyFacts } from '../src/modules/brief/domain/signals.js';
import type { BriefFileRow, BriefPrRow, FindingRow, StoredIntentView } from '../src/modules/brief/types.js';

/**
 * Brief facts collection (spec pr-risk-brief): hunk ranges, provenance sources,
 * determinism, project-context paths, risk signals, path exclusion.
 * Pure domain functions; no I/O.
 * AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-44.
 */

const HEAD = 'head0001';
const MARKER = 'UNIQUE_PATCH_MARKER_7f3a91';

const pr: BriefPrRow = {
  id: 'pr-1',
  workspaceId: 'ws-1',
  repoId: 'repo-1',
  number: 7,
  title: 'Move session handling',
  author: 'ada',
  body: 'Moves session handling to a token store.',
  branch: 'feat/session',
  base: 'main',
  headSha: HEAD,
  filesHeadSha: HEAD,
  additions: 40,
  deletions: 10,
  filesCount: 3,
};

const blast = (over: Partial<BlastRadius> = {}): BlastRadius => ({
  changed_symbols: [],
  downstream: [],
  summary: '',
  head_sha: HEAD,
  index_sha: 'idx0001',
  indexed_at: null,
  degraded: false,
  reason: null,
  stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
  truncated: false,
  ...over,
});

const file = (path: string, additions = 5, deletions = 1, patch: string | null = null): BriefFileRow => ({
  path,
  additions,
  deletions,
  patch,
});

const intentView = (head: string | null = HEAD): StoredIntentView => ({
  intent: 'Make sessions expire',
  in_scope: ['session store'],
  out_of_scope: ['login UI'],
  head_sha: head,
  generated_at: '2026-12-09T09:00:00.000Z',
  issueTitles: ['Sessions never expire'],
});

type BuildOver = Partial<Parameters<typeof buildFacts>[0]>;
function build(over: BuildOver = {}) {
  const files = over.files ?? [file('src/session.ts', 5, 1, `@@ -1,2 +1,3 @@\n+${MARKER}\n ctx\n`)];
  return buildFacts({
    pr,
    files,
    roles: new Map<string, SmartDiffRole>(files.map((f) => [f.path, 'core'])),
    tooBig: false,
    intent: intentView(),
    blast: blast(),
    findings: [],
    reviewForHead: true,
    docPaths: [],
    ...over,
  });
}
const source = (r: ReturnType<typeof build>, kind: string) => r.sources.find((s) => s.kind === kind);

describe('parseHunkRanges (AC-4)', () => {
  it('AC-4 derives new-side ranges from @@ headers, in file order, with a stable id per hunk', () => {
    const patch = '@@ -1,3 +10,5 @@ fn a\n+x\n ctx\n@@ -20,2 +30,4 @@\n+y\n';
    const { hunks, valid } = parseHunkRanges(patch, 3);
    expect(valid).toBe(true);
    expect(hunks.map((h) => [h.newStart, h.newLines])).toEqual([
      [10, 5],
      [30, 4],
    ]);
    expect(hunks.every((h) => h.fileIndex === 3)).toBe(true);
    expect(hunks[0]!.id).toMatch(/^hunk:3\./);
    expect(new Set(hunks.map((h) => h.id)).size).toBe(2);
  });

  it('EC-13 (AC-4) drops a pure-deletion hunk (+c,0)', () => {
    const { hunks } = parseHunkRanges('@@ -5,3 +4,0 @@\n-a\n-b\n-c\n@@ -20,1 +30,2 @@\n+y\n', 0);
    expect(hunks.map((h) => [h.newStart, h.newLines])).toEqual([[30, 2]]);
  });

  it('AC-4 keeps at most 20 hunks per file, the first 20 in file order', () => {
    const patch = Array.from({ length: 25 }, (_, i) => `@@ -${i * 10 + 1},1 +${i * 10 + 1},2 @@\n+l\n`).join('');
    const { hunks } = parseHunkRanges(patch, 0);
    expect(hunks).toHaveLength(20);
    expect(hunks[0]!.newStart).toBe(1);
    expect(hunks[19]!.newStart).toBe(191);
  });

  it('EC-12 (AC-4) a null patch or one without a valid header is file-level only: valid=false, no hunks', () => {
    expect(parseHunkRanges(null, 0)).toEqual({ hunks: [], valid: false });
    expect(parseHunkRanges('Binary files differ', 0)).toEqual({ hunks: [], valid: false });
  });

  it('EC-12 (AC-4) buildFacts counts files without a usable patch in filesWithoutPatch', () => {
    const r = build({
      files: [file('a.ts', 1, 0, '@@ -1,1 +1,2 @@\n+x\n'), file('b.png', 1, 0, null), file('c.ts', 1, 0, 'garbage')],
    });
    expect(r.filesWithoutPatch).toBe(2);
  });
});

describe('buildFacts sources and provenance', () => {
  it('AC-2 emits exactly one source entry per kind, each with a status and an explicit reason', () => {
    const r = build();
    expect(r.sources.map((s) => s.kind).sort()).toEqual(
      ['blast_radius', 'description', 'diff', 'findings', 'intent', 'linked_issues', 'pr_metadata', 'project_context'].sort(),
    );
    for (const s of r.sources) expect(s.reason === null || typeof s.reason === 'string').toBe(true);
    expect(source(r, 'pr_metadata')).toMatchObject({ status: 'used', reason: null });
    expect(source(r, 'project_context')).toMatchObject({ status: 'skipped', reason: 'empty' });
  });

  it('AC-3 no patch line content reaches the facts object', () => {
    const r = build();
    expect(r.facts.files.map((f) => f.path)).toEqual(['src/session.ts']);
    expect(JSON.stringify(r.facts)).not.toContain(MARKER);
  });

  it('AC-5 an unproven files revision (files_head_sha null) marks diff stale and findings skipped', () => {
    const r = build({ pr: { ...pr, filesHeadSha: null }, findings: null, reviewForHead: false });
    expect(source(r, 'diff')).toMatchObject({ status: 'stale', reason: 'files_revision_unproven' });
    expect(source(r, 'findings')).toMatchObject({ status: 'skipped', reason: 'files_revision_unproven' });
    expect(r.facts.files).toHaveLength(1);
  });

  it('AC-5 files_head_sha different from head_sha is treated the same', () => {
    const r = build({ pr: { ...pr, filesHeadSha: 'older' }, findings: null, reviewForHead: false });
    expect(source(r, 'diff')).toMatchObject({ status: 'stale', reason: 'files_revision_unproven' });
    expect(source(r, 'findings')).toMatchObject({ status: 'skipped', reason: 'files_revision_unproven' });
  });

  it('AC-6 no stored intent: intent and linked_issues are missing with intent_missing, facts carry no intent', () => {
    const r = build({ intent: null });
    expect(source(r, 'intent')).toMatchObject({ status: 'missing', reason: 'intent_missing' });
    expect(source(r, 'linked_issues')).toMatchObject({ status: 'missing', reason: 'intent_missing' });
    expect(r.facts.intent).toBeNull();
  });

  it('EC-15 (AC-6) a stale intent is still used and marked stale with intent_stale', () => {
    const r = build({ intent: intentView('older-head') });
    expect(source(r, 'intent')).toMatchObject({ status: 'stale', reason: 'intent_stale' });
    expect(r.facts.intent).toBe('Make sessions expire');
  });

  it('EC-16 (AC-7) a degraded blast read is degraded with the blast reason', () => {
    const r = build({ blast: blast({ degraded: true, reason: 'index_failed' }) });
    expect(source(r, 'blast_radius')).toMatchObject({ status: 'degraded', reason: 'index_failed' });
  });

  it('AC-7 a truncated blast read is truncated', () => {
    const r = build({ blast: blast({ truncated: true }) });
    expect(source(r, 'blast_radius')?.status).toBe('truncated');
  });
});

describe('buildFacts determinism (AC-8)', () => {
  const files = [
    file('src/z.ts', 1, 1),
    file('src/b.ts', 20, 10),
    file('src/a.ts', 20, 10),
    file('src/tests/x.test.ts', 100, 0),
    file('src/w.ts', 3, 3),
  ];
  const roles = new Map<string, SmartDiffRole>([
    ['src/z.ts', 'core'],
    ['src/b.ts', 'core'],
    ['src/a.ts', 'core'],
    ['src/tests/x.test.ts', 'tests'],
    ['src/w.ts', 'wiring'],
  ]);

  it('AC-8 orders files by role, then churn descending, then path ascending', () => {
    const r = build({ files, roles });
    expect(r.facts.files.map((f) => f.path)).toEqual([
      'src/a.ts',
      'src/b.ts',
      'src/z.ts',
      'src/w.ts',
      'src/tests/x.test.ts',
    ]);
  });

  it('AC-8 identical inputs give identical facts, ids and order, whatever the input order', () => {
    const a = build({ files, roles });
    const b = build({ files: [...files].reverse(), roles });
    expect(b.facts).toEqual(a.facts);
    expect(b.sources).toEqual(a.sources);
  });

  it('AC-8 orders findings by severity, file, start_line and symbols by callers_total desc, name', () => {
    const f = (id: string, severity: string, file: string, startLine: number): FindingRow => ({
      id,
      file,
      startLine,
      endLine: startLine,
      severity,
      title: `t-${id}`,
      status: 'open',
    });
    const findings = [
      f('f1', 'SUGGESTION', 'a.ts', 1),
      f('f2', 'WARNING', 'b.ts', 5),
      f('f3', 'CRITICAL', 'z.ts', 9),
      f('f4', 'WARNING', 'b.ts', 2),
      f('f5', 'WARNING', 'a.ts', 50),
    ];
    const sym = (name: string) => ({ name, file: 'src/session.ts', kind: 'function' });
    const down = (symbol: string, total: number) => ({
      symbol,
      callers: [],
      endpoints_affected: [],
      crons_affected: [],
      callers_total: total,
    });
    const r = build({
      findings,
      blast: blast({
        changed_symbols: [sym('alpha'), sym('beta'), sym('gamma')],
        downstream: [down('alpha', 1), down('beta', 5), down('gamma', 5)],
        stats: { symbols: 3, callers: 0, endpoints: 0, crons: 0 },
      }),
    });
    expect(r.facts.findings.map((x) => x.title)).toEqual(['t-f3', 't-f5', 't-f4', 't-f2', 't-f1']);
    expect(r.facts.symbols.map((s) => s.name)).toEqual(['beta', 'gamma', 'alpha']);
  });
});

describe('buildFacts project-context documents (AC-9)', () => {
  it('AC-9 keeps at most 10 document paths, sorted ascending, as doc facts; source used', () => {
    const docPaths = Array.from({ length: 12 }, (_, i) => `docs/${String.fromCharCode(108 - i)}.md`);
    const r = build({ docPaths });
    expect(r.facts.docs).toHaveLength(10);
    expect(r.facts.docs.map((d) => d.value)).toEqual([...docPaths].sort().slice(0, 10));
    expect(r.facts.docs.every((d) => /^doc:\d+$/.test(d.id))).toBe(true);
    expect(source(r, 'project_context')?.status).toBe('used');
  });

  it('AC-9 no documents: source skipped with empty and no doc facts', () => {
    const r = build({ docPaths: [] });
    expect(r.facts.docs).toEqual([]);
    expect(source(r, 'project_context')).toMatchObject({ status: 'skipped', reason: 'empty' });
  });
});

describe('risk signals (AC-10)', () => {
  const ff = (path: string, role: SmartDiffRole = 'core', additions = 5, deletions = 1) => ({
    id: `file:${path}`,
    path,
    role,
    additions,
    deletions,
    hasPatch: true,
  });
  const noBlast = { degraded: false, truncated: false, indexSha: null };
  const kindOf = (files: ReturnType<typeof ff>[], path: string) =>
    deriveSignals({ files, blast: noBlast, tooBig: false }).find((s) => s.file === path)?.kind;

  it('AC-10 path rules: auth, migration, config, dependency and ci files each carry their signal and file', () => {
    const files = [
      ff('src/auth/session.ts'),
      ff('db/migrations/0017_x.sql'),
      ff('.env.example'),
      ff('package.json'),
      ff('.github/workflows/ci.yml'),
      ff('src/plain.ts'),
    ];
    expect(kindOf(files, 'src/auth/session.ts')).toBe('auth');
    expect(kindOf(files, 'db/migrations/0017_x.sql')).toBe('migration');
    expect(kindOf(files, '.env.example')).toBe('config');
    expect(kindOf(files, 'package.json')).toBe('dependency');
    expect(kindOf(files, '.github/workflows/ci.yml')).toBe('ci');
    expect(kindOf(files, 'src/plain.ts')).toBeUndefined();
  });

  it('AC-10 a test-role file with additions 0 and deletions > 0 is a deleted_test signal', () => {
    const files = [ff('src/a.test.ts', 'tests', 0, 12), ff('src/b.test.ts', 'tests', 3, 12)];
    expect(kindOf(files, 'src/a.test.ts')).toBe('deleted_test');
    expect(kindOf(files, 'src/b.test.ts')).toBeUndefined();
  });

  it('AC-10 signal ids are signal:<n> and unique', () => {
    const signals = deriveSignals({
      files: [ff('src/auth/a.ts'), ff('package.json')],
      blast: noBlast,
      tooBig: false,
    });
    expect(signals).toHaveLength(2);
    expect(signals.every((s) => /^signal:\d+$/.test(s.id))).toBe(true);
    expect(new Set(signals.map((s) => s.id)).size).toBe(2);
  });

  it('AC-10 buildFacts adds file-less public_surface, scheduled_job and large_pr signals', () => {
    const r = build({
      tooBig: true,
      blast: blast({
        downstream: [
          { symbol: 's', callers: [], endpoints_affected: ['GET /x'], crons_affected: ['nightly'], callers_total: 0 },
        ],
        stats: { symbols: 1, callers: 0, endpoints: 1, crons: 1 },
      }),
    });
    const fileless = r.facts.signals.filter((s) => s.file === null).map((s) => s.kind).sort();
    expect(fileless).toEqual(['large_pr', 'public_surface', 'scheduled_job']);
  });

  it('AC-10 dependency facts: valid added package names with their new-side line, as dep:<n>', () => {
    const patch = [
      '@@ -1,2 +1,4 @@',
      ' {',
      '   "dependencies": {',
      '+    "left-pad": "^1.3.0",',
      '+    "@scope/pkg": "2.0.0",',
    ].join('\n');
    const deps = parseDependencyFacts('package.json', patch, 0);
    expect(deps.map((d) => [d.name, d.line, d.path])).toEqual([
      ['left-pad', 3, 'package.json'],
      ['@scope/pkg', 4, 'package.json'],
    ]);
    expect(deps.every((d) => /^dep:\d+$/.test(d.id))).toBe(true);
  });

  it('AC-10 names failing the package-name pattern are ignored; non-manifests give no dependency facts', () => {
    const patch = '@@ -1,1 +1,3 @@\n {\n+    "Bad Name!": "1",\n+    "UPPER": "1",\n';
    expect(parseDependencyFacts('package.json', patch, 0)).toEqual([]);
    expect(parseDependencyFacts('src/a.ts', '@@ -1,1 +1,2 @@\n {\n+    "left-pad": "1",\n', 0)).toEqual([]);
    expect(parseDependencyFacts('package.json', null, 0)).toEqual([]);
  });
});

describe('path exclusion (AC-44)', () => {
  const secretPath = `config/sk_live_${'aB3dE5gH7jK9mN1pQ3sT'}.json`;

  it('AC-44 excludes paths that are too long, absolute, traversing, control-char or secret-bearing', () => {
    expect(isExcludedPath(`src/${'a'.repeat(510)}.ts`)).toBe(true);
    expect(isExcludedPath('/etc/passwd')).toBe(true);
    expect(isExcludedPath('src/../../etc/passwd')).toBe(true);
    expect(isExcludedPath('src/a\nb.ts')).toBe(true);
    expect(isExcludedPath('src/a\u0007b.ts')).toBe(true);
    expect(isExcludedPath(secretPath)).toBe(true);
  });

  it('AC-44 keeps ordinary paths, including names that merely contain two dots', () => {
    expect(isExcludedPath('src/session.ts')).toBe(false);
    expect(isExcludedPath('src/a..b.ts')).toBe(false);
    expect(isExcludedPath(`src/${'a'.repeat(100)}.ts`)).toBe(false);
  });

  it('EC-49 (AC-44) buildFacts drops excluded paths from every fact and counts them', () => {
    const r = build({ files: [file('src/ok.ts'), file(secretPath), file('/etc/passwd')] });
    expect(r.facts.files.map((f) => f.path)).toEqual(['src/ok.ts']);
    expect(r.droppedPaths).toBe(2);
    expect(JSON.stringify(r.facts)).not.toContain('sk_live_');
  });
});
