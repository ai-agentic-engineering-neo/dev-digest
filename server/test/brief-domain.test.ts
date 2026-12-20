/**
 * M5 PR Brief — pure domain rules (server AC-8, AC-11 to AC-33, AC-40, AC-41).
 * TDD: fails until S3/S4 add `modules/brief/domain.ts` and `constants.ts`.
 *
 * Every budget and token-cap case counts with ONE real `TiktokenTokenizer`
 * (`cl100k_base`); the same `count` goes to the code under test and to
 * `promptTokens` for the assertion, on the final messages.
 *
 * Assumption (the plan leaves the `buildFacts` input open): it takes the facts the
 * service has already gathered —
 * `{ title, description, files: { path, additions, deletions, role, ranges }[],
 *    intent: PrIntentRecord | null, blast: BlastRadius | null,
 *    findings: { file, line, severity, title }[], specs: { path, content }[] }`.
 * Rendering is reached through `fitBriefToBudget` with a huge budget; no test calls
 * `renderBriefMessages` with its (unspecified) `BudgetView`.
 */
import { describe, it, expect } from 'vitest';
import type { BlastRadius, PrBrief, PrIntentRecord } from '@devdigest/shared';
import { TiktokenTokenizer } from '../src/adapters/tokenizer/index.js';
import {
  buildFacts,
  capTokens,
  fitBriefToBudget,
  isStaleBrief,
  missingInputs,
  newSideRanges,
  outputTokenCap,
  parseFileRef,
  promptTokens,
  rankAttachedDocs,
  toStoredBrief,
  validateBrief,
  type LineRange,
} from '../src/modules/brief/domain.js';
import {
  BRIEF_INPUT_CAPS,
  BRIEF_MAX_TOKENS,
  BRIEF_MAX_TOKENS_REASONING,
} from '../src/modules/brief/constants.js';

const tokenizer = new TiktokenTokenizer();
const count = (text: string): number => tokenizer.count(text);
count('warm up the encoder'); // load the BPE ranks once, outside any timed case

const UNBOUNDED = Number.MAX_SAFE_INTEGER;
const ALLOWED_TRIMMED = [
  'specs',
  'findings',
  'blast_callers',
  'files',
  'description',
  'hunk_ranges',
  'blast_symbols',
];

type Input = Parameters<typeof buildFacts>[0];

// ---------- fixtures ----------

const words = (n: number, tag = 'w') => Array.from({ length: n }, (_, i) => `${tag}${i}`).join(' ');

function file(path: string, additions = 1, deletions = 0, ranges: LineRange[] = [{ start: 1, end: 3 }], role = 'core') {
  return { path, additions, deletions, role, ranges };
}

function input(over: Record<string, unknown> = {}): Input {
  return {
    title: 'Add refunds',
    description: 'Adds partial refunds.',
    files: [file('src/a.ts', 7, 2, [{ start: 12, end: 18 }])],
    intent: null,
    blast: null,
    findings: [],
    specs: [],
    ...over,
  } as unknown as Input;
}

function intentRecord(over: Partial<PrIntentRecord> = {}): PrIntentRecord {
  return {
    pr_id: 'pr1',
    intent: 'Let support agents refund part of an order.',
    in_scope: ['refund endpoint'],
    out_of_scope: ['ledger changes'],
    status: 'ready',
    change_type: 'feature',
    confidence: 'explicit',
    sources: [],
    input_hash: 'h',
    head_sha: 'sha',
    provider: 'openai',
    model: 'gpt-4.1',
    tokens_in: 1,
    tokens_out: 1,
    cost_usd: null,
    total_cost_usd: 0,
    error: null,
    risk_areas: [],
    created_at: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

const source = (label: string) => ({
  kind: 'issue' as const,
  label,
  url: null,
  ref: null,
  fetched: false,
  chars: 0,
  note: null,
});

function blastOf(over: Partial<BlastRadius> = {}): BlastRadius {
  return { changed_symbols: [], downstream: [], summary: 'Refund touches billing.', ...over };
}

function callers(n: number, tag = 'caller') {
  return {
    symbol: 'refund',
    callers: Array.from({ length: n }, (_, i) => ({ name: `${tag}_${i}`, file: `src/${tag}${i}.ts`, line: i + 1 })),
    endpoints_affected: [`GET /endpoint_${tag}`],
    crons_affected: [`cron_${tag}`],
  };
}

function manyHunks(hunks: number): string {
  return Array.from({ length: hunks }, (_, i) => `@@ -${i * 10 + 1},3 +${i * 10 + 1},3 @@\n body ${i}`).join('\n');
}

/** Input large enough that every AC-20 cut (and the AC-40 ones) is needed. */
function heavy(over: Record<string, unknown> = {}): Input {
  return input({
    description: words(2000, 'd'),
    files: Array.from({ length: 150 }, (_, i) =>
      file(`src/f${String(i).padStart(3, '0')}.ts`, 200 - i, 1, [
        { start: 1, end: 3 },
        { start: 10, end: 12 },
        { start: 20, end: 22 },
      ]),
    ),
    findings: Array.from({ length: 300 }, (_, i) => ({
      file: `src/f${String(i % 150).padStart(3, '0')}.ts`,
      line: 1,
      severity: 'WARNING',
      title: `finding title ${i} ${words(6, 'x')}`,
    })),
    blast: blastOf({
      changed_symbols: [{ name: 'refund', file: 'src/f000.ts', kind: 'function' }],
      downstream: [callers(400)],
    }),
    specs: [1, 2, 3].map((n) => ({ path: `docs/spec${n}.md`, content: words(3000, `sp${n}_`) })),
    ...over,
  });
}

const text = (messages: { content: string }[]) => messages.map((m) => m.content).join('\n');
const fit = (i: Input, budget = UNBOUNDED) => fitBriefToBudget(buildFacts(i, BRIEF_INPUT_CAPS, count), count, budget);
const tokensOf = (i: Input) => promptTokens(fit(i).messages, count);

function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

/** Lengths of every run of `ch` that is at least `min` long. */
function runs(s: string, ch: string, min = 20): number[] {
  return (s.match(new RegExp(`${ch}{${min},}`, 'g')) ?? []).map((m) => m.length);
}

const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

function cjk(n: number, seed = 0): string {
  return Array.from({ length: n }, (_, i) => String.fromCodePoint(0x4e00 + ((seed + i * 37) % 20000))).join('');
}
function emoji(n: number): string {
  return Array.from({ length: n }, (_, i) => String.fromCodePoint(0x1f600 + (i % 80))).join('');
}

// ---------- newSideRanges (AC-12) ----------

describe('newSideRanges', () => {
  it('server AC-12: @@ -10,4 +12,7 @@ gives the new-side range 12-18', () => {
    expect(newSideRanges('@@ -10,4 +12,7 @@\n context')).toEqual([{ start: 12, end: 18 }]);
  });

  it('server AC-12: a missing count is 1, a zero count gives no range, several hunks keep their order', () => {
    expect(newSideRanges('@@ -5 +7 @@\n x')).toEqual([{ start: 7, end: 7 }]);
    expect(newSideRanges('@@ -5,2 +0,0 @@\n-gone')).toEqual([]);
    expect(newSideRanges('@@ -1,2 +1,2 @@\n a\n@@ -30,3 +40,5 @@\n b')).toEqual([
      { start: 1, end: 2 },
      { start: 40, end: 44 },
    ]);
  });

  it('server AC-11: only lines that start with @@ are headers; a body line that looks like one is ignored', () => {
    const patch = '@@ -1,1 +2,2 @@\n+@@ -1,1 +99,1 @@\n SENTINEL_HUNK_BODY';
    expect(newSideRanges(patch)).toEqual([{ start: 2, end: 3 }]);
    expect(newSideRanges(null)).toEqual([]);
    expect(newSideRanges(undefined)).toEqual([]);
  });
});

// ---------- prompt content (AC-11 to AC-18, AC-23) ----------

describe('brief prompt facts', () => {
  it('server AC-11: the rendered messages carry the ranges but never a hunk body line', () => {
    const patch = '@@ -10,4 +12,7 @@\n context\n+SENTINEL_HUNK_BODY\n-removed';
    const ranges = newSideRanges(patch);
    const { messages } = fit(input({ files: [file('src/a.ts', 1, 1, ranges)] }));
    expect(text(messages)).toContain('12-18');
    expect(text(messages)).not.toContain('SENTINEL_HUNK_BODY');
  });

  it('server AC-12: every file shows path, additions, deletions, role and new-side ranges', () => {
    const { messages } = fit(
      input({
        files: [
          file('src/a.ts', 7, 2, [{ start: 12, end: 18 }], 'core'),
          file('test/a.test.ts', 4, 0, [{ start: 1, end: 4 }], 'tests'),
        ],
      }),
    );
    const t = text(messages);
    expect(t).toContain('src/a.ts');
    expect(t).toContain('test/a.test.ts');
    expect(t).toContain('12-18');
    expect(t).toContain('1-4');
    expect(t).toContain('+7');
    expect(t).toMatch(/[-−]2/);
    expect(t).toContain('core');
    expect(t).toContain('tests');
  });

  it('server AC-13: a ready intent adds intent, scope, change type and risk areas; a failed one adds nothing', () => {
    const ready = intentRecord({
      intent: 'INTENT_MARK refund support',
      in_scope: ['IN_MARK one'],
      out_of_scope: ['OUT_MARK one'],
      change_type: 'bugfix',
      risk_areas: [{ kind: 'security', label: 'RISK_MARK auth', paths: ['src/a.ts'] }],
    });
    const t = text(fit(input({ intent: ready })).messages);
    for (const m of ['INTENT_MARK', 'IN_MARK', 'OUT_MARK', 'bugfix', 'RISK_MARK']) expect(t).toContain(m);
    const failed = text(fit(input({ intent: { ...ready, status: 'failed' } })).messages);
    expect(failed).not.toContain('INTENT_MARK');
    expect(failed).not.toContain('RISK_MARK');
  });

  it('server AC-14: the blast summary, changed symbols and a caller file:line are present', () => {
    const blast = blastOf({
      summary: 'BLAST_SUMMARY_MARK',
      changed_symbols: [{ name: 'refundOrder', file: 'src/a.ts', kind: 'function' }],
      downstream: [
        {
          symbol: 'refundOrder',
          callers: [{ name: 'payHandler', file: 'src/callers/pay.ts', line: 42 }],
          endpoints_affected: [],
          crons_affected: [],
        },
      ],
    });
    const t = text(fit(input({ blast })).messages);
    expect(t).toContain('BLAST_SUMMARY_MARK');
    expect(t).toContain('refundOrder');
    expect(t).toContain('payHandler');
    expect(t).toContain('src/callers/pay.ts:42');
  });

  it('server AC-15: the description is cut to 4,000 characters; a 64 KB body of \\r renders in under 50 ms', () => {
    const body = '\r'.repeat(64 * 1024);
    const started = performance.now();
    const { messages } = fit(input({ description: body }));
    const elapsed = performance.now() - started;
    expect((text(messages).match(/\r/g) ?? []).length).toBeLessThanOrEqual(4000);
    expect(elapsed).toBeLessThan(50);
    const longText = fit(input({ description: `${'a'.repeat(4000)}TAIL_MARK${'b'.repeat(100)}` }));
    expect(text(longText.messages)).not.toContain('TAIL_MARK');
  });

  it('server AC-16: issue sources add their label (reference and title), other source kinds do not', () => {
    const intent = intentRecord({
      sources: [source('#12 Fix login'), { ...source('branch feat/x'), kind: 'branch' }],
    });
    const t = text(fit(input({ intent })).messages);
    expect(t).toContain('#12 Fix login');
    expect(t).not.toContain('branch feat/x');
  });

  it('server AC-17: findings are listed most severe first (CRITICAL, WARNING, SUGGESTION)', () => {
    const findings = [
      { file: 'src/a.ts', line: 7, severity: 'SUGGESTION', title: 'SUGG_TITLE' },
      { file: 'src/a.ts', line: 42, severity: 'CRITICAL', title: 'CRIT_TITLE' },
      { file: 'src/a.ts', line: 9, severity: 'WARNING', title: 'WARN_TITLE' },
    ];
    const t = text(fit(input({ findings })).messages);
    expect(t).toContain('CRITICAL');
    expect(t).toContain('src/a.ts');
    expect(t.indexOf('CRIT_TITLE')).toBeGreaterThan(-1);
    expect(t.indexOf('CRIT_TITLE')).toBeLessThan(t.indexOf('WARN_TITLE'));
    expect(t.indexOf('WARN_TITLE')).toBeLessThan(t.indexOf('SUGG_TITLE'));
  });

  it('server AC-18: rankAttachedDocs orders by distinct enabled agents (3/2/1/1/1), then path, de-duplicated', () => {
    const at = (agentId: string, path: string) => ({ agentId, path });
    const attachments = [
      at('a1', 'docs/z.md'),
      at('a2', 'docs/z.md'),
      at('a3', 'docs/z.md'),
      at('a1', 'docs/y.md'),
      at('a2', 'docs/y.md'),
      at('a1', 'docs/c.md'),
      at('a2', 'docs/a.md'),
      at('a3', 'docs/b.md'),
      at('a3', 'docs/b.md'), // the same agent twice counts once
    ];
    expect(rankAttachedDocs(attachments)).toEqual([
      'docs/z.md',
      'docs/y.md',
      'docs/a.md',
      'docs/b.md',
      'docs/c.md',
    ]);
  });

  it('server AC-23: each untrusted value appears only inside an <untrusted> fence', () => {
    const marks = {
      title: 'TITLE_FENCE_MARK',
      description: 'DESC_FENCE_MARK',
      issue: 'ISSUE_FENCE_MARK',
      spec: 'SPEC_FENCE_MARK',
      intent: 'INTENT_FENCE_MARK',
      finding: 'FINDING_FENCE_MARK',
      path: 'src/fence-me.ts',
      caller: 'CALLER_FENCE_MARK',
      symbol: 'DOWNSTREAM_SYMBOL_FENCE_MARK',
    };
    const i = input({
      title: marks.title,
      description: marks.description,
      files: [file(marks.path, 3, 1, [{ start: 1, end: 3 }])],
      intent: intentRecord({ intent: marks.intent, sources: [source(marks.issue)] }),
      blast: blastOf({
        changed_symbols: [{ name: 'sym', file: marks.path, kind: 'function' }],
        downstream: [
          { symbol: marks.symbol, callers: [{ name: marks.caller, file: 'src/other.ts', line: 3 }], endpoints_affected: [], crons_affected: [] },
        ],
      }),
      findings: [{ file: marks.path, line: 2, severity: 'WARNING', title: marks.finding }],
      specs: [{ path: 'docs/s.md', content: marks.spec }],
    });
    const t = text(fit(i).messages);
    const spans = [...t.matchAll(/<untrusted source="[^"]*">[\s\S]*?<\/untrusted>/g)].map((m) => [m.index!, m.index! + m[0].length]);
    for (const mark of Object.values(marks)) {
      const at: number[] = [];
      for (let from = t.indexOf(mark); from !== -1; from = t.indexOf(mark, from + 1)) at.push(from);
      expect(at.length, mark).toBeGreaterThan(0);
      for (const pos of at) {
        expect(spans.some(([s, e]) => pos >= s! && pos < e!), `${mark} at ${pos}`).toBe(true);
      }
    }
  });
});

// ---------- budget (AC-19 to AC-22, AC-40, AC-41) ----------

describe('brief budget', () => {
  it('server AC-19: inputs sized well past 8,000 tokens still give a prompt of at most 8,000 tokens', () => {
    const big = heavy();
    expect(tokensOf(big)).toBeGreaterThan(20_000);
    const fitted = fit(big, 8000);
    expect(promptTokens(fitted.messages, count)).toBeLessThanOrEqual(8000);
    expect(fitted.inputTokens).toBe(promptTokens(fitted.messages, count));
  });

  it('server AC-20: a prompt exactly at the budget gets no cut', () => {
    const i = input({ specs: [{ path: 'docs/s.md', content: words(400) }] });
    const uncut = tokensOf(i);
    const fitted = fit(i, uncut);
    expect(fitted.trimmed).toEqual([]);
    expect(fitted.inputTokens).toBe(uncut);
  });

  it('server AC-20: one token under the budget applies only the first needed cut, specs last first', () => {
    const one = { path: 'docs/one.md', content: `ONE_SPEC_MARK ${words(400, 'a')}` };
    const two = { path: 'docs/two.md', content: `TWO_SPEC_MARK ${words(400, 'b')}` };
    const withOne = tokensOf(input({ specs: [one] }));
    const both = fit(input({ specs: [one, two] }), withOne);
    expect(both.trimmed).toEqual(['specs']);
    expect(text(both.messages)).toContain('ONE_SPEC_MARK');
    expect(text(both.messages)).not.toContain('TWO_SPEC_MARK');
    expect(both.inputTokens).toBeLessThanOrEqual(withOne);

    const uncut = tokensOf(input({ specs: [one] }));
    const under = fit(input({ specs: [one] }), uncut - 1);
    expect(under.trimmed).toEqual(['specs']);
    expect(under.inputTokens).toBeLessThanOrEqual(uncut - 1);
  });

  it('server AC-20: a fixture needing every cut lists them in spec order and ends within the budget', () => {
    const big = heavy() as unknown as Record<string, unknown> & { files: ReturnType<typeof file>[]; description: string };
    const top100 = [...big.files].sort((a, b) => b.additions + b.deletions - (a.additions + a.deletions)).slice(0, 100);
    const target = {
      ...big,
      specs: [],
      findings: [],
      blast: blastOf({ changed_symbols: [{ name: 'refund', file: 'src/f000.ts', kind: 'function' }] }),
      files: top100,
    };
    const afterAll = tokensOf({ ...target, description: big.description.slice(0, 1000) } as unknown as Input);
    const beforeDescription = tokensOf(target as unknown as Input);
    const budget = afterAll + 150;
    expect(beforeDescription).toBeGreaterThan(budget); // the description cut is really needed

    const fitted = fit(big as unknown as Input, budget);
    expect(fitted.trimmed.slice(0, 5)).toEqual(['specs', 'findings', 'blast_callers', 'files', 'description']);
    expect(new Set(fitted.trimmed).size).toBe(fitted.trimmed.length);
    expect(fitted.inputTokens).toBe(promptTokens(fitted.messages, count));
    expect(fitted.inputTokens).toBeLessThanOrEqual(budget);
  });

  it('server AC-20: the blast_callers cut also removes endpoints and crons; summary and changed symbols stay', () => {
    const blast = blastOf({
      summary: 'KEEP_SUMMARY_MARK',
      changed_symbols: [{ name: 'keepSymbol', file: 'src/a.ts', kind: 'function' }],
      downstream: [callers(300, 'gone')],
    });
    const without = tokensOf(input({ blast: { ...blast, downstream: [] } }));
    const fitted = fit(input({ blast }), without + 30);
    expect(fitted.trimmed).toEqual(['blast_callers']);
    const t = text(fitted.messages);
    expect(t).not.toContain('gone_0');
    expect(t).not.toContain('endpoint_gone');
    expect(t).not.toContain('cron_gone');
    expect(t).toContain('KEEP_SUMMARY_MARK');
    expect(t).toContain('keepSymbol');
  });

  it('server AC-21: after every cut the title, the intent and the system prompt are untouched', () => {
    const title = 'T'.repeat(300);
    const intent = intentRecord({ intent: `${'B'.repeat(600)}` });
    const big = heavy({ title: `${title}${'T'.repeat(500)}`, intent });
    const baseline = fit(input(), UNBOUNDED).messages[0]!;
    const fitted = fit(big, 8000);
    expect(fitted.trimmed.length).toBeGreaterThan(3);
    expect(fitted.messages[0]).toEqual(baseline);
    expect(runs(text(fitted.messages), 'T')).toEqual([300]);
    expect(runs(text(fitted.messages), 'B')).toEqual([600]);
    expect(buildFacts(big, BRIEF_INPUT_CAPS, count).title).toBe(title);
  });

  it('server AC-22: oversized specs and callers give trimmed equal to [specs, blast_callers]', () => {
    const i = input({
      specs: [1, 2, 3].map((n) => ({ path: `docs/s${n}.md`, content: words(3000, `s${n}_`) })),
      blast: blastOf({ changed_symbols: [{ name: 'refund', file: 'src/a.ts', kind: 'function' }], downstream: [callers(600)] }),
    });
    const fitted = fit(i, 8000);
    expect(fitted.trimmed).toEqual(['specs', 'blast_callers']);
    expect(fitted.inputTokens).toBeLessThanOrEqual(8000);
  });

  it('server AC-40: 300 files with 50 hunks keep 20 ranges and "+30 more", fit, and still validate the 40th hunk', () => {
    const files = Array.from({ length: 300 }, (_, i) => {
      const path = `src/big${String(i).padStart(3, '0')}.ts`;
      return file(path, 100 + (i % 7), 1, newSideRanges(manyHunks(50)));
    });
    const i = heavy({ files, findings: [], specs: [], description: 'short' });
    const fitted = fit(i, 8000);
    const t = text(fitted.messages);
    expect(promptTokens(fitted.messages, count)).toBeLessThanOrEqual(8000);
    expect(t).toContain('+30 more');
    expect(fitted.trimmed).toContain('hunk_ranges');
    expect(fitted.trimmed).toContain('files');
    expect(new Set(fitted.trimmed).size).toBe(fitted.trimmed.length);
    expect(fitted.trimmed.every((v) => ALLOWED_TRIMMED.includes(v))).toBe(true);

    // the AC-31 check still uses every range of the file: hunk #40 starts at line 391
    const all = newSideRanges(manyHunks(50));
    const out = validateBrief(
      {
        summary: 's',
        risks: [],
        review_focus: [{ file: 'src/big000.ts', line: 392, reason: 'hunk 40' }],
      },
      { prFiles: new Map([['src/big000.ts', all]]), blastFiles: new Set() },
    );
    expect(out.review_focus).toHaveLength(1);
  });

  it('server AC-40: 600 changed symbols are cut to 50 and "+550 more" after every earlier cut', () => {
    const symbols = Array.from({ length: 600 }, (_, i) => ({
      name: `sym${String(i).padStart(4, '0')}`,
      file: `src/symbol-file-${i}.ts`,
      kind: 'function',
    }));
    const i = heavy({
      files: [file('src/a.ts', 5, 1)],
      blast: blastOf({ changed_symbols: symbols, downstream: [callers(100)] }),
    });
    const fitted = fit(i, 8000);
    const t = text(fitted.messages);
    expect(promptTokens(fitted.messages, count)).toBeLessThanOrEqual(8000);
    expect(t).toContain('+550 more');
    expect(t).toContain('sym0000');
    expect(t).toContain('sym0049');
    expect(t).not.toContain('sym0050');
    expect((t.match(/sym\d{4}\b/g) ?? []).length).toBe(50);
    expect(fitted.trimmed[fitted.trimmed.length - 1]).toBe('blast_symbols');
    expect(fitted.trimmed.filter((v) => v === 'blast_symbols')).toHaveLength(1);
  });

  it('server AC-41: oversized inputs are capped to the M3 numbers, never listed in trimmed, and the prompt fits', () => {
    const big = heavy({
      title: 'A'.repeat(20_000),
      intent: intentRecord({
        intent: 'B'.repeat(5000),
        in_scope: Array.from({ length: 30 }, () => 'C'.repeat(1000)),
        out_of_scope: Array.from({ length: 30 }, () => 'D'.repeat(1000)),
        risk_areas: Array.from({ length: 12 }, () => ({
          kind: 'security' as const,
          label: 'E'.repeat(500),
          paths: ['F'.repeat(1000), 'F'.repeat(1000), 'F'.repeat(1000), 'F'.repeat(1000)],
        })),
        sources: Array.from({ length: 9 }, () => source('G'.repeat(1000))),
      }),
      blast: blastOf({
        summary: 'H'.repeat(2000),
        changed_symbols: [{ name: 'I'.repeat(500), file: 'src/x.ts', kind: 'function' }],
        downstream: [callers(400)],
      }),
    });
    const fitted = fit(big, 8000);
    const t = text(fitted.messages);
    expect(promptTokens(fitted.messages, count)).toBeLessThanOrEqual(8000);
    expect(runs(t, 'A')).toEqual([300]);
    expect(runs(t, 'B')).toEqual([600]);
    expect(runs(t, 'C')).toEqual(Array(8).fill(200));
    expect(runs(t, 'D')).toEqual(Array(8).fill(200));
    expect(runs(t, 'E')).toEqual(Array(5).fill(80));
    expect(runs(t, 'F', 100)).toEqual(Array(15).fill(300));
    expect(runs(t, 'G')).toEqual(Array(5).fill(200));
    expect(runs(t, 'H')).toEqual([300]);
    expect(runs(t, 'I')).toEqual([120]);
    expect(fitted.trimmed.every((v) => ALLOWED_TRIMMED.includes(v))).toBe(true);
  });

  it('server AC-41: the fixed instructions at the maximum item counts measure at most 2,000 tokens', () => {
    const x = 'x';
    const i = input({
      title: x,
      description: x,
      files: [],
      intent: intentRecord({
        intent: x,
        in_scope: Array(8).fill(x),
        out_of_scope: Array(8).fill(x),
        risk_areas: Array.from({ length: 5 }, () => ({ kind: 'other' as const, label: x, paths: [x, x, x] })),
        sources: Array.from({ length: 5 }, () => source(x)),
      }),
      blast: blastOf({ summary: x }),
    });
    expect(tokensOf(i)).toBeLessThanOrEqual(2000);
  });

  it('server AC-41: dense text (CJK, emoji) is held to its token caps, keeps its start and is not listed in trimmed', () => {
    const titleIn = cjk(300, 1);
    const intentIn = `IN:${cjk(597, 2)}`;
    const scopeIn = (tag: string, n: number) => `${tag}${n}:${cjk(196, n + 3)}`;
    const labelIn = (n: number) => `L${n}:${emoji(80)}`;
    const pathIn = (n: number) => `P${n}:${emoji(298)}`;
    const issueIn = (n: number) => `#${n} ${cjk(190, n + 9)}`;
    const summaryIn = `BS:${cjk(297, 5)}`;
    const big = heavy({
      title: titleIn,
      intent: intentRecord({
        intent: intentIn,
        in_scope: Array.from({ length: 8 }, (_, n) => scopeIn('SI', n)),
        out_of_scope: Array.from({ length: 8 }, (_, n) => scopeIn('SO', n)),
        risk_areas: Array.from({ length: 5 }, (_, n) => ({
          kind: 'other' as const,
          label: labelIn(n),
          paths: [pathIn(n), pathIn(n + 10), pathIn(n + 20)],
        })),
        sources: Array.from({ length: 5 }, (_, n) => source(issueIn(n))),
      }),
      blast: blastOf({ summary: summaryIn, downstream: [callers(300)] }),
    });
    const facts = buildFacts(big, BRIEF_INPUT_CAPS, count);
    const fitted = fitBriefToBudget(facts, count, 8000);
    expect(promptTokens(fitted.messages, count)).toBeLessThanOrEqual(8000);
    expect(fitted.trimmed.every((v) => ALLOWED_TRIMMED.includes(v))).toBe(true);

    const check = (value: string | undefined, original: string, cap: number) => {
      expect(value, original.slice(0, 6)).toBeDefined();
      expect(count(value!)).toBeLessThanOrEqual(cap);
      expect(original.startsWith(value!)).toBe(true);
      expect(value!.length).toBeGreaterThan(0);
      expect(value!).not.toMatch(LONE_SURROGATE);
    };
    check(facts.title, titleIn, 150);
    const intentStrings = strings(facts.intent);
    const find = (prefix: string) => intentStrings.find((s) => s.startsWith(prefix));
    check(find('IN:'), intentIn, 300);
    for (let n = 0; n < 8; n++) {
      check(find(`SI${n}:`), scopeIn('SI', n), 100);
      check(find(`SO${n}:`), scopeIn('SO', n), 100);
    }
    for (let n = 0; n < 5; n++) {
      check(find(`L${n}:`), labelIn(n), 40);
      check(find(`P${n}:`), pathIn(n), 100);
      check(find(`P${n + 10}:`), pathIn(n + 10), 100);
      check(find(`P${n + 20}:`), pathIn(n + 20), 100);
      check(facts.issues[n], issueIn(n), 100);
    }
    check(strings(facts.blast).find((s) => s.startsWith('BS:')), summaryIn, 150);
  });

  it('server AC-41: capTokens returns an English text under its cap unchanged with one count, and never splits an emoji', () => {
    let calls = 0;
    const counting = (s: string) => {
      calls++;
      return count(s);
    };
    const english = 'plain text under the cap';
    expect(capTokens(english, 100, counting)).toBe(english);
    expect(calls).toBe(1);

    const dense = emoji(200);
    const capped = capTokens(dense, 20, count);
    expect(count(capped)).toBeLessThanOrEqual(20);
    expect(capped.length).toBeGreaterThan(0);
    expect(dense.startsWith(capped)).toBe(true);
    expect(capped).not.toMatch(LONE_SURROGATE);
  });
});

// ---------- missing inputs (AC-24 to AC-26) ----------

describe('missingInputs', () => {
  const specsOk = { attached: 2, cloned: true, read: 2 };
  const call = (over: Record<string, unknown>) =>
    missingInputs({ intent: intentRecord(), blast: blastOf({ changed_symbols: [{ name: 's', file: 'f', kind: 'k' }] }), blastFailed: false, specs: specsOk, ...over } as never);

  it('server AC-24: no intent gives intent:not_computed, a failed one intent:failed, a ready one nothing', () => {
    expect(call({ intent: undefined })).toContain('intent:not_computed');
    expect(call({ intent: intentRecord({ status: 'failed' }) })).toContain('intent:failed');
    expect(call({})).toEqual([]);
  });

  it('server AC-25: a degraded blast gives its reason, a caller limit gives blast:caller_limit, nothing or a port failure gives blast:no_data', () => {
    expect(call({ blast: blastOf({ degraded: true, reason: 'index_failed' }) })).toContain('blast:index_failed');
    expect(
      call({ blast: blastOf({ changed_symbols: [{ name: 's', file: 'f', kind: 'k' }], caller_limit: 50 }) }),
    ).toContain('blast:caller_limit');
    expect(call({ blast: blastOf() })).toContain('blast:no_data');
    expect(call({ blast: undefined, blastFailed: true })).toContain('blast:no_data');
  });

  it('server AC-26: nothing attached, no clone, or nothing readable', () => {
    expect(call({ specs: { attached: 0, cloned: true, read: 0 } })).toContain('specs:none_attached');
    expect(call({ specs: { attached: 2, cloned: false, read: 0 } })).toContain('specs:no_clone');
    expect(call({ specs: { attached: 2, cloned: true, read: 0 } })).toContain('specs:none_attached');
  });
});

// ---------- output validation (AC-27 to AC-33) ----------

describe('validateBrief', () => {
  const R = (start: number, end: number): LineRange => ({ start, end });
  const prFiles = new Map<string, LineRange[]>([
    ['package.json', [R(1, 5)]],
    ['src/a.ts', [R(10, 20)]],
    ['weird:x', [R(1, 3)]],
    ['src/deleted.ts', []],
    ['src/new-name.ts', [R(1, 9)]],
  ]);
  const blastFiles = new Set(['src/blast.ts']);
  const ctx = { prFiles, blastFiles };
  const known = new Set([...prFiles.keys(), ...blastFiles]);

  const risk = (file_refs: string[], over: Record<string, unknown> = {}) => ({
    kind: 'security',
    title: 'Risk title',
    explanation: 'Because.',
    severity: 'high' as const,
    file_refs,
    ...over,
  });
  const gen = (over: Record<string, unknown> = {}) =>
    ({ summary: 'Summary', risks: [], review_focus: [], ...over }) as Parameters<typeof validateBrief>[0];
  const focus = (file: string, line: number, reason = 'why') => ({ file, line, reason });

  it('server AC-27: a reference to a file outside the PR and the blast map is removed, a changed one stays', () => {
    const out = validateBrief(gen({ risks: [risk(['src/a.ts:12', 'src/ghost.ts'])] }), ctx);
    expect(out.risks).toHaveLength(1);
    expect(out.risks[0]!.file_refs).toEqual(['src/a.ts:12']);
  });

  it('server AC-27: a blast-map file is a valid risk reference', () => {
    const out = validateBrief(gen({ risks: [risk(['src/blast.ts'])] }), ctx);
    expect(out.risks[0]!.file_refs).toEqual(['src/blast.ts']);
  });

  it('server AC-28: a risk with no reference left is dropped', () => {
    const out = validateBrief(gen({ risks: [risk(['src/ghost.ts']), risk(['src/a.ts'], { title: 'Kept' })] }), ctx);
    expect(out.risks.map((r) => r.title)).toEqual(['Kept']);
    expect(out.stats.risksKept).toBe(1);
    expect(out.stats.risksDropped).toBe(1);
  });

  it('server AC-29: parseFileRef splits at the last colon only for N or N-M, and matches the path exactly', () => {
    expect(parseFileRef('package.json', known)).toMatchObject({ path: 'package.json' });
    expect(parseFileRef('src/a.ts:12', known)).toMatchObject({ path: 'src/a.ts', start: 12 });
    expect(parseFileRef('src/a.ts:12-18', known)).toMatchObject({ path: 'src/a.ts', start: 12, end: 18 });
    expect(parseFileRef('weird:x', known)).toMatchObject({ path: 'weird:x' });
    for (const bad of ['src/a.ts:x', 'src/a.ts:0', 'src/a.ts:9-3', 'src/a.ts:+3', ':12', '', './src/a.ts', 'b/src/a.ts', 'SRC/a.ts']) {
      expect(parseFileRef(bad, known), JSON.stringify(bad)).toBeNull();
    }
  });

  it.each([
    ['package.json', true],
    ['src/a.ts:12', true],
    ['src/a.ts:12-18', true],
    ['weird:x', true],
    ['src/deleted.ts', true], // in the PR file list with no patch: kept as a risk reference
    ['src/blast.ts', true], // blast-only file: accepted for a risk
    ['src/a.ts:x', false],
    ['src/a.ts:0', false],
    ['src/a.ts:9-3', false],
    ['src/a.ts:+3', false],
    ['src/a.ts:12-', false],
    ['src/a.ts:-3', false],
    [':12', false],
    ['', false],
    ['./src/a.ts', false],
    ['a/src/a.ts', false],
    ['b/src/a.ts', false],
    ['SRC/a.ts', false],
    ['src/old-name.ts', false], // the old path of a renamed file
  ])('server AC-29: reference %j is kept: %s', (ref, kept) => {
    const out = validateBrief(gen({ risks: [risk([ref])] }), ctx);
    expect(out.risks.length).toBe(kept ? 1 : 0);
    if (kept) expect(out.risks[0]!.file_refs).toEqual([ref]);
  });

  it('server AC-29: the first kept reference is the click target', () => {
    const out = validateBrief(gen({ risks: [risk(['src/ghost.ts', 'src/a.ts:12-18', 'package.json'])] }), ctx);
    expect(out.risks[0]!.file_refs).toEqual(['src/a.ts:12-18', 'package.json']);
  });

  it('server AC-30: a focus item on a blast-only file or an unknown file is dropped', () => {
    const out = validateBrief(gen({ review_focus: [focus('src/blast.ts', 1), focus('src/ghost.ts', 1), focus('src/a.ts', 15)] }), ctx);
    expect(out.review_focus.map((f) => f.file)).toEqual(['src/a.ts']);
  });

  it('server AC-31: a line outside every new-side range is dropped, a file with no patch drops all items', () => {
    const out = validateBrief(
      gen({
        review_focus: [focus('src/a.ts', 99), focus('src/a.ts', 15), focus('src/deleted.ts', 1), focus('src/deleted.ts', 2)],
      }),
      ctx,
    );
    expect(out.review_focus).toEqual([focus('src/a.ts', 15)]);
    expect(out.stats.focusKept).toBe(1);
    expect(out.stats.focusDropped).toBe(3);
  });

  it('server AC-32: the model order is kept after a middle item is dropped', () => {
    const out = validateBrief(
      gen({ review_focus: [focus('src/a.ts', 19, 'first'), focus('src/a.ts', 99, 'dropped'), focus('package.json', 2, 'third'), focus('src/a.ts', 10, 'fourth')] }),
      ctx,
    );
    expect(out.review_focus.map((f) => f.reason)).toEqual(['first', 'third', 'fourth']);
  });

  it('server AC-33: clamps to 5 risks, 7 focus items, summary 800, titles 80, reasons 200 and maps an unknown kind to other', () => {
    const risks = Array.from({ length: 9 }, (_, n) =>
      risk(['src/a.ts:12'], { title: `${n}${'t'.repeat(200)}`, kind: n === 0 ? 'db_migration' : n === 1 ? 'security' : 'config' }),
    );
    const review_focus = Array.from({ length: 10 }, (_, n) => focus('src/a.ts', 10 + n, `${n}${'r'.repeat(400)}`));
    const out = validateBrief(gen({ summary: 's'.repeat(2000), risks, review_focus }), ctx);
    expect(out.summary).toHaveLength(800);
    expect(out.risks).toHaveLength(5);
    expect(out.risks.every((r) => r.title.length <= 80)).toBe(true);
    expect(out.risks[0]!.title).toBe(risks[0]!.title.slice(0, 80));
    expect(out.risks[0]!.kind).toBe('other');
    expect(out.risks[1]!.kind).toBe('security');
    expect(out.review_focus).toHaveLength(7);
    expect(out.review_focus.every((f) => f.reason.length <= 200)).toBe(true);
    expect(out.review_focus.map((f) => f.line)).toEqual([10, 11, 12, 13, 14, 15, 16]);
  });
});

// ---------- stored shape, staleness, output cap (AC-3, AC-8) ----------

describe('stored brief', () => {
  const meta = {
    headSha: 'sha-b',
    generatedAt: '2026-12-06T10:00:00.000Z',
    provider: 'openai',
    model: 'gpt-4.1',
    missing: ['intent:not_computed'],
    trimmed: ['specs'],
  };
  const validated = {
    summary: 'S',
    risks: [{ kind: 'other', title: 'T', explanation: 'E', severity: 'low' as const, file_refs: ['src/a.ts'] }],
    review_focus: [{ file: 'src/a.ts', line: 3, reason: 'R' }],
    stats: { risksKept: 1, risksDropped: 0, focusKept: 1, focusDropped: 0 },
  };

  it('server AC-8: toStoredBrief carries exactly the contract keys and no intent, blast, history or stats', () => {
    const brief = toStoredBrief(validated, meta);
    expect(Object.keys(brief).sort()).toEqual(
      ['generated_at', 'head_sha', 'missing', 'model', 'provider', 'review_focus', 'risks', 'summary', 'trimmed'].sort(),
    );
    expect(brief).toMatchObject({ head_sha: 'sha-b', provider: 'openai', model: 'gpt-4.1', missing: ['intent:not_computed'], trimmed: ['specs'] });
  });

  it('server AC-3: a brief is stale only when its head SHA differs from the PR head', () => {
    const brief = toStoredBrief(validated, meta) as PrBrief;
    expect(isStaleBrief(brief, 'sha-b')).toBe(false);
    expect(isStaleBrief(brief, 'sha-c')).toBe(true);
  });

  it('server AC-6: outputTokenCap is 2,000, or 16,000 for a reasoning model (a vendor/ prefix is ignored)', () => {
    expect(outputTokenCap('gpt-4.1')).toBe(BRIEF_MAX_TOKENS);
    expect(outputTokenCap('claude-test')).toBe(BRIEF_MAX_TOKENS);
    for (const m of ['gpt-5-mini', 'o3', 'o4-mini', 'o1', 'openai/gpt-5-nano']) {
      expect(outputTokenCap(m), m).toBe(BRIEF_MAX_TOKENS_REASONING);
    }
  });
});
