import { describe, it, expect } from 'vitest';
import { groundOutput, resolveEvidenceRef } from '../src/modules/brief/domain/grounding.js';
import { cleanText, inlineCodeTokens } from '../src/modules/brief/domain/text.js';
import type { BriefLlmOutput } from '../src/modules/brief/llm-schema.js';
import type { BriefFacts, GroundingContext, HunkFact } from '../src/modules/brief/types.js';

/**
 * Brief grounding (spec pr-risk-brief): evidence -> refs, line clipping, basis,
 * severity cap, plain-text cleaning, inline-code check, output redaction.
 * AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-42. Pure domain functions.
 */

const HEAD = 'head0001';
const SECRET = `sk_live_${'aB3dE5gH7jK9mN1pQ3sT'}`;

const hunk = (fileIndex: number, hunkIndex: number, newStart: number, newLines: number): HunkFact => ({
  id: `hunk:${fileIndex}.${hunkIndex}`,
  fileIndex,
  hunkIndex,
  oldStart: newStart,
  oldLines: newLines,
  newStart,
  newLines,
});

const fileFact = (i: number, path: string) => ({
  id: `file:${i}`,
  path,
  role: 'core' as const,
  additions: 3,
  deletions: 1,
  hasPatch: true,
});

function facts(over: Partial<BriefFacts> = {}): BriefFacts {
  const extra = Array.from({ length: 10 }, (_, i) => fileFact(4 + i, `src/extra-${i}.ts`));
  return {
    pr: { title: 'T', author: 'a', branch: 'b', base: 'main', additions: 1, deletions: 1 },
    description: null,
    files: [
      fileFact(0, 'src/a.ts'),
      fileFact(1, 'src/b.ts'),
      fileFact(2, 'src/c.ts'),
      fileFact(3, 'package.json'),
      ...extra,
    ],
    hunks: [hunk(0, 0, 10, 11), hunk(0, 1, 40, 10), hunk(2, 0, 15, 16), hunk(3, 0, 1, 5)],
    findings: [
      { id: 'finding:0', file: 'src/a.ts', startLine: 12, endLine: 14, severity: 'WARNING', title: 'F0' },
      { id: 'finding:1', file: 'src/outside.ts', startLine: 5, endLine: 6, severity: 'WARNING', title: 'F1' },
      { id: 'finding:2', file: 'src/a.ts', startLine: 25, endLine: 26, severity: 'WARNING', title: 'F2' },
      { id: 'finding:3', file: 'src/c.ts', startLine: 10, endLine: 20, severity: 'WARNING', title: 'F3' },
    ],
    symbols: [
      { id: 'symbol:0', name: 'rotateKey', file: 'src/a.ts', callersTotal: 2 },
      { id: 'symbol:1', name: 'elsewhere', file: 'src/zzz.ts', callersTotal: 1 },
    ],
    callers: [
      { id: 'caller:0', name: 'useB', file: 'src/b.ts', line: 99, symbolId: 'symbol:0' },
      { id: 'caller:1', name: 'main', file: 'src/other.ts', line: 7, symbolId: 'symbol:0' },
    ],
    endpoints: [{ id: 'endpoint:0', value: 'GET /x' }],
    crons: [{ id: 'cron:0', value: 'nightly' }],
    scopes: [{ id: 'scope:0', value: 'session store' }],
    issues: [{ id: 'issue:0', value: 'Sessions never expire' }],
    docs: [{ id: 'doc:0', value: 'docs/a.md' }],
    signals: [
      { id: 'signal:0', kind: 'auth', file: 'src/a.ts' },
      { id: 'signal:1', kind: 'large_pr', file: null },
    ],
    deps: [{ id: 'dep:0', name: 'left-pad', path: 'package.json', line: 3 }],
    intent: null,
    blast: { degraded: false, truncated: false, indexSha: 'idx1' },
    ...over,
  };
}
const ctx = (over: Partial<GroundingContext> = {}, f: BriefFacts = facts()): GroundingContext => ({
  facts: f,
  headSha: HEAD,
  linesProven: true,
  ...over,
});

type Risk = BriefLlmOutput['risks'][number];
const risk = (over: Partial<Risk> = {}): Risk => ({
  title: 'Session expiry handling',
  severity: 'medium',
  kind: 'auth',
  explanation: 'Check expiry.',
  evidence: ['file:0'],
  ...over,
});
const out = (over: Partial<BriefLlmOutput> = {}): BriefLlmOutput => ({
  summary: 'Summary.',
  risks: [risk()],
  review_focus: [],
  ...over,
});

describe('resolveEvidenceRef (AC-18, AC-19)', () => {
  it('AC-18 file: resolves to the file, lines null, location diff, sha = head', () => {
    expect(resolveEvidenceRef('file:0', ctx())).toEqual({
      path: 'src/a.ts',
      start_line: null,
      end_line: null,
      location: 'diff',
      sha: HEAD,
    });
  });

  it('AC-18 hunk: resolves to the file and the hunk new-side range', () => {
    expect(resolveEvidenceRef('hunk:0.0', ctx())).toEqual({
      path: 'src/a.ts',
      start_line: 10,
      end_line: 20,
      location: 'diff',
      sha: HEAD,
    });
  });

  it('AC-18 finding: a PR file gives a diff ref; a file outside the PR gives an outside_diff ref with lines kept', () => {
    expect(resolveEvidenceRef('finding:0', ctx())).toMatchObject({
      path: 'src/a.ts',
      start_line: 12,
      end_line: 14,
      location: 'diff',
      sha: HEAD,
    });
    expect(resolveEvidenceRef('finding:1', ctx())).toEqual({
      path: 'src/outside.ts',
      start_line: 5,
      end_line: 6,
      location: 'outside_diff',
      sha: HEAD,
    });
  });

  it('AC-18 caller: in a PR file is file-level diff at head; outside the PR it keeps the line at index_sha', () => {
    expect(resolveEvidenceRef('caller:0', ctx())).toEqual({
      path: 'src/b.ts',
      start_line: null,
      end_line: null,
      location: 'diff',
      sha: HEAD,
    });
    expect(resolveEvidenceRef('caller:1', ctx())).toMatchObject({
      path: 'src/other.ts',
      start_line: 7,
      location: 'outside_diff',
      sha: 'idx1',
    });
  });

  it('EC-10 (AC-18) an outside caller with no index_sha gets sha null', () => {
    const f = facts({ blast: { degraded: false, truncated: false, indexSha: null } });
    expect(resolveEvidenceRef('caller:1', ctx({}, f))).toMatchObject({ location: 'outside_diff', sha: null });
  });

  it('AC-18 symbol: ref only when its file is a PR file (file-level); otherwise no ref', () => {
    expect(resolveEvidenceRef('symbol:0', ctx())).toEqual({
      path: 'src/a.ts',
      start_line: null,
      end_line: null,
      location: 'diff',
      sha: HEAD,
    });
    expect(resolveEvidenceRef('symbol:1', ctx())).toBeNull();
  });

  it('AC-18 dep: the manifest file with the dependency line as start = end', () => {
    expect(resolveEvidenceRef('dep:0', ctx())).toEqual({
      path: 'package.json',
      start_line: 3,
      end_line: 3,
      location: 'diff',
      sha: HEAD,
    });
  });

  it('AC-18 signal: file-level when it has a file; file-less signals give no ref', () => {
    expect(resolveEvidenceRef('signal:0', ctx())).toMatchObject({ path: 'src/a.ts', start_line: null, location: 'diff' });
    expect(resolveEvidenceRef('signal:1', ctx())).toBeNull();
  });

  it('AC-18 context-only evidence (endpoint, cron, scope, issue, doc) and unknown ids give no ref', () => {
    expect(resolveEvidenceRef('file:0', ctx())).not.toBeNull();
    for (const id of ['endpoint:0', 'cron:0', 'scope:0', 'issue:0', 'doc:0', 'file:99', 'finding:/etc/passwd:1', 'nonsense']) {
      expect(resolveEvidenceRef(id, ctx()), id).toBeNull();
    }
  });

  it('AC-19 a line is kept only inside a validated hunk: a finding outside every hunk becomes file-level (EC-9)', () => {
    expect(resolveEvidenceRef('finding:2', ctx())).toMatchObject({
      path: 'src/a.ts',
      start_line: null,
      end_line: null,
      location: 'diff',
    });
  });

  it('EC-43 (AC-19) a finding 10-20 over a hunk 15-30 is clipped to 15-20', () => {
    expect(resolveEvidenceRef('finding:3', ctx())).toMatchObject({ path: 'src/c.ts', start_line: 15, end_line: 20 });
  });

  it('EC-8 (AC-19) with an unproven revision every diff ref is file-level, lines null', () => {
    const c = ctx({ linesProven: false });
    expect(resolveEvidenceRef('hunk:0.0', c)).toMatchObject({ path: 'src/a.ts', start_line: null, end_line: null, location: 'diff' });
    expect(resolveEvidenceRef('finding:0', c)).toMatchObject({ start_line: null, end_line: null });
    expect(resolveEvidenceRef('dep:0', c)).toMatchObject({ start_line: null, end_line: null });
  });
});

describe('groundOutput risks (AC-17)', () => {
  it('AC-17 unknown evidence ids are removed; a risk with no ref-bearing evidence left is dropped and counted', () => {
    const g = groundOutput(
      out({
        risks: [
          risk({ title: 'Keeps', evidence: ['bogus:9', 'file:1'] }),
          risk({ title: 'Context only', evidence: ['endpoint:0', 'issue:0', 'doc:0'] }),
          risk({ title: 'No ref', evidence: ['symbol:1', 'signal:1'] }),
        ],
      }),
      ctx(),
    );
    expect(g.risks.map((r) => r.title)).toEqual(['Keeps']);
    expect(g.risks[0]!.evidence).toEqual(['file:1']);
    expect(g.risks[0]!.refs.map((r) => r.path)).toEqual(['src/b.ts']);
    expect(g.dropped.risks).toBe(2);
  });

  it('EC-33 (AC-17) at most 6 risks, in model order; at most 5 evidence ids and 3 refs per risk', () => {
    const many = Array.from({ length: 15 }, (_, i) => risk({ title: `R${i}` }));
    const g = groundOutput(out({ risks: many }), ctx());
    expect(g.risks.map((r) => r.title)).toEqual(['R0', 'R1', 'R2', 'R3', 'R4', 'R5']);

    const ev = ['file:0', 'file:1', 'file:2', 'hunk:0.0', 'hunk:0.1', 'finding:0', 'caller:0', 'file:3'];
    const g2 = groundOutput(out({ risks: [risk({ evidence: ev })] }), ctx());
    expect(g2.risks[0]!.evidence).toEqual(ev.slice(0, 5));
    expect(g2.risks[0]!.refs.length).toBeLessThanOrEqual(3);
    expect(g2.risks[0]!.refs.length).toBeGreaterThan(0);
  });

  it('AC-17 refs are deduplicated by (path, start_line)', () => {
    const g = groundOutput(out({ risks: [risk({ evidence: ['file:0', 'file:0', 'symbol:0', 'signal:0'] })] }), ctx());
    expect(g.risks[0]!.refs).toHaveLength(1);
  });

  it('AC-17 basis is finding when a finding: id remains, otherwise inferred; the model supplies none', () => {
    const g = groundOutput(
      out({ risks: [risk({ title: 'F', evidence: ['finding:0'] }), risk({ title: 'I', evidence: ['file:0'] })] }),
      ctx(),
    );
    expect(g.risks.map((r) => [r.title, r.basis])).toEqual([
      ['F', 'finding'],
      ['I', 'inferred'],
    ]);
  });

  it('EC-41 (AC-17) an inferred high risk is stored as medium and counted; a finding-based high stays high', () => {
    const g = groundOutput(
      out({
        risks: [
          risk({ title: 'Inferred', severity: 'high', evidence: ['file:0'] }),
          risk({ title: 'Cited', severity: 'high', evidence: ['finding:0'] }),
          risk({ title: 'Low', severity: 'low', evidence: ['file:1'] }),
        ],
      }),
      ctx(),
    );
    expect(g.risks.map((r) => [r.title, r.severity])).toEqual([
      ['Inferred', 'medium'],
      ['Cited', 'high'],
      ['Low', 'low'],
    ]);
    expect(g.adjusted.severity).toBe(1);
  });
});

describe('groundOutput review focus (AC-20)', () => {
  const focus = (anchor: string, reason = 'Read this.') => ({ anchor, reason, evidence: [] as string[] });

  it('AC-20 keeps only hunk, finding, caller and file anchors that resolve; basis is model', () => {
    const g = groundOutput(
      out({
        risks: [],
        review_focus: [
          focus('hunk:0.0'),
          focus('finding:0'),
          focus('caller:1'),
          focus('file:1'),
          focus('symbol:0'),
          focus('dep:0'),
          focus('signal:0'),
          focus('endpoint:0'),
          focus('file:99'),
          focus('/etc/passwd:1'),
        ],
      }),
      ctx(),
    );
    expect(g.review_focus.map((f) => f.ref.path)).toEqual(['src/a.ts', 'src/a.ts', 'src/other.ts', 'src/b.ts']);
    expect(g.review_focus.every((f) => f.basis === 'model')).toBe(true);
    expect(g.dropped.focus).toBe(6);
  });

  it('AC-20 items are deduplicated by resolved (path, start_line), first kept', () => {
    const g = groundOutput(
      out({ risks: [], review_focus: [focus('file:1', 'first'), focus('file:1', 'second'), focus('caller:0', 'third')] }),
      ctx(),
    );
    expect(g.review_focus).toHaveLength(1);
    expect(g.review_focus[0]!.reason).toBe('first');
    expect(g.dropped.focus).toBe(2);
  });

  it('EC-33 (AC-20) at most 8 items, in model order', () => {
    const anchors = ['file:0', 'file:1', 'file:2', 'file:3', ...Array.from({ length: 8 }, (_, i) => `file:${4 + i}`)];
    const g = groundOutput(out({ risks: [], review_focus: anchors.map((a) => focus(a)) }), ctx());
    expect(g.review_focus).toHaveLength(8);
    expect(g.review_focus.map((f) => f.ref.path).slice(0, 4)).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts', 'package.json']);
  });

  it('AC-20 a hunk anchor carries the validated line range (AC-19)', () => {
    const g = groundOutput(out({ risks: [], review_focus: [focus('hunk:0.1')] }), ctx());
    expect(g.review_focus[0]!.ref).toMatchObject({ path: 'src/a.ts', start_line: 40, end_line: 49, location: 'diff', sha: HEAD });
  });
});

describe('text cleaning (AC-21, AC-22)', () => {
  it('AC-21 cleanText removes control characters, keeps spaces, and leaves HTML/Markdown as plain text (EC-34)', () => {
    expect(cleanText('ab\u0000c\u0007d e', 50)).toBe('abcd e');
    expect(cleanText('<b>bold</b> **x**', 50)).toBe('<b>bold</b> **x**');
  });

  it('AC-21 cleanText truncates over-length text to the cap with a trailing ellipsis; empty becomes null', () => {
    const t = cleanText('x'.repeat(700), 600)!;
    expect(t.length).toBeLessThanOrEqual(600);
    expect(t.endsWith('…')).toBe(true);
    expect(t.startsWith('x'.repeat(100))).toBe(true);
    expect(cleanText('\u0007\u0000', 600)).toBeNull();
    expect(cleanText('', 600)).toBeNull();
  });

  it('AC-21 groundOutput caps summary 600, title 80, explanation 500, reason 160 and stores an empty summary as null', () => {
    const long = (n: number) => 'y'.repeat(n);
    const g = groundOutput(
      out({
        summary: long(900),
        risks: [risk({ title: long(200), explanation: long(900) })],
        review_focus: [{ anchor: 'file:0', reason: long(400), evidence: [] }],
      }),
      ctx(),
    );
    expect(g.summary!.length).toBeLessThanOrEqual(600);
    expect(g.summary!.endsWith('…')).toBe(true);
    expect(g.risks[0]!.title.length).toBeLessThanOrEqual(80);
    expect(g.risks[0]!.explanation!.length).toBeLessThanOrEqual(500);
    expect(g.review_focus[0]!.reason!.length).toBeLessThanOrEqual(160);
    expect(groundOutput(out({ summary: ' \u0007\u0000' }), ctx()).summary).toBeNull();
  });

  it('AC-22 inlineCodeTokens returns the backtick spans of a text', () => {
    expect(inlineCodeTokens('use `foo` and `bar.baz()` here')).toEqual(['foo', 'bar.baz()']);
    expect(inlineCodeTokens('no code here')).toEqual([]);
  });

  it('AC-22 an explanation with an inline-code token outside its cited facts becomes null and is counted', () => {
    const g = groundOutput(
      out({
        risks: [
          risk({ title: 'Bad', explanation: 'Look at `/etc/passwd` first.', evidence: ['file:0'] }),
          risk({
            title: 'Good',
            explanation: 'See `rotateKey` in `a.ts` and `src/a.ts`.',
            evidence: ['file:0', 'symbol:0'],
          }),
        ],
      }),
      ctx(),
    );
    expect(g.risks.map((r) => [r.title, r.explanation])).toEqual([
      ['Bad', null],
      ['Good', 'See `rotateKey` in `a.ts` and `src/a.ts`.'],
    ]);
    expect(g.dropped.text).toBe(1);
  });

  it('AC-22 the same rule nulls a focus reason but keeps the item', () => {
    const g = groundOutput(
      out({
        risks: [],
        review_focus: [
          { anchor: 'hunk:0.0', reason: 'Check `invented()` here.', evidence: [] },
          { anchor: 'file:1', reason: 'Check `b.ts` here.', evidence: [] },
        ],
      }),
      ctx(),
    );
    expect(g.review_focus.map((f) => f.reason)).toEqual([null, 'Check `b.ts` here.']);
    expect(g.dropped.text).toBe(1);
  });
});

describe('output redaction (AC-42)', () => {
  it('AC-42 secrets in summary, risk title/explanation and focus reason are redacted and counted per class', () => {
    const g = groundOutput(
      out({
        summary: `Key ${SECRET} leaked`,
        risks: [risk({ title: `Rotate ${SECRET}`, explanation: `Contains ${SECRET}` })],
        review_focus: [{ anchor: 'file:0', reason: `See ${SECRET}`, evidence: [] }],
      }),
      ctx(),
    );
    expect(g.risks).toHaveLength(1);
    expect(JSON.stringify(g)).not.toContain(SECRET);
    expect(g.redactionsOutput['sk']).toBeGreaterThanOrEqual(4);
  });

  it('AC-42 ref paths are stored as they are (never in redacted form)', () => {
    const g = groundOutput(out({ risks: [risk({ evidence: ['file:1'] })] }), ctx());
    expect(g.risks[0]!.refs[0]!.path).toBe('src/b.ts');
  });
});
