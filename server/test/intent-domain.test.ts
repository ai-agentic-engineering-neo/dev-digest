import { describe, expect, it } from 'vitest';
import type { PrIntentRecord } from '@devdigest/shared';
import {
  capIntent,
  classifierLogLine,
  finalConfidence,
  isStale,
  mergeMissingContext,
  parseDocLinks,
  parseIssueRefs,
  partsWithTokens,
  runTraceIntent,
  sanitizeRef,
  scopeFilterApplies,
} from '../src/modules/intent/domain.js';

const REPO = { owner: 'acme', name: 'api' };

describe('sanitizeRef', () => {
  it('drops query string and fragment from URLs and plain refs', () => {
    expect(sanitizeRef('https://acme.atlassian.net/browse/PAY-1?token=abc#x')).toBe(
      'https://acme.atlassian.net/browse/PAY-1',
    );
    expect(sanitizeRef('docs/plan.md#step-2')).toBe('docs/plan.md');
    expect(sanitizeRef('docs/plan.md?raw=1')).toBe('docs/plan.md');
  });

  it('keeps issue numbers in plain refs', () => {
    expect(sanitizeRef('#12')).toBe('#12');
    expect(sanitizeRef('acme/web#3')).toBe('acme/web#3');
  });
});

describe('parseIssueRefs', () => {
  it('finds closing keywords (#N, owner/repo#N) and GitHub issue/PR URLs, skipping the PR itself', () => {
    const body = [
      'Closes #12, fixes: #5 and resolved #12 again.',
      'See https://github.com/acme/api/issues/40 and https://github.com/acme/api/pull/7.',
      'Mentions #99 without a keyword.',
    ].join('\n');
    const { refs, unavailable } = parseIssueRefs(body, REPO, 7);
    expect(refs.map((r) => r.ref)).toEqual(['#12', '#5', '#40']);
    expect(refs[0]!.repo).toEqual(REPO);
    expect(unavailable).toEqual([]);
  });

  it('lists issues in other repos as unavailable, never as refs to fetch', () => {
    const body = 'Fixes other-org/private#5. See https://github.com/acme/web/issues/3 and acme/api#8 via fixes ACME/API#8.';
    const { refs, unavailable } = parseIssueRefs(body, REPO, 7);
    expect(refs.map((r) => r.ref)).toEqual(['#8']);
    expect(unavailable).toEqual([
      { kind: 'linked_issue', ref: 'other-org/private#5', reason: 'cross-repo link' },
      { kind: 'linked_issue', ref: 'acme/web#3', reason: 'cross-repo link' },
    ]);
  });

  it('returns nothing for an empty body', () => {
    expect(parseIssueRefs(null, REPO, 1)).toEqual({ refs: [], unavailable: [] });
  });

  it('stays fast on a hostile description (no quadratic regex backtracking)', () => {
    const hostile = [
      `fix${' '.repeat(60_000)}`,
      `http://a${'.'.repeat(60_000)}a`,
      `fixes:${' \t'.repeat(30_000)}x`,
    ];
    for (const body of hostile) {
      const start = performance.now();
      parseIssueRefs(body, REPO, 7);
      parseDocLinks(body, REPO);
      expect(performance.now() - start).toBeLessThan(250);
    }
  });
});

describe('parseDocLinks', () => {
  it('keeps same-repo markdown blobs (ref from the URL) and repo-relative .md paths', () => {
    const body = [
      'Spec: https://github.com/acme/api/blob/main/docs/spec.md?plain=1#L3',
      'Plan in `specs/M3-plan.md`, notes in ./docs/notes.md.',
      'Code link https://github.com/acme/api/blob/main/src/index.ts is not a doc.',
    ].join('\n');
    const { docs, unavailable } = parseDocLinks(body, REPO);
    expect(docs).toEqual([
      { kind: 'spec', path: 'docs/spec.md', gitRef: 'main', ref: 'https://github.com/acme/api/blob/main/docs/spec.md' },
      { kind: 'plan', path: 'specs/M3-plan.md', gitRef: null, ref: 'specs/M3-plan.md' },
      { kind: 'spec', path: 'docs/notes.md', gitRef: null, ref: 'docs/notes.md' },
    ]);
    expect(unavailable).toEqual([]);
  });

  it('lists non-GitHub hosts, tree links, wiki pages and cross-repo blobs as unavailable, never as docs', () => {
    const body = [
      'Ticket https://acme.atlassian.net/browse/PAY-12?focusedCommentId=1',
      'Notion https://www.notion.so/acme/Rate-limit-plan-abc123',
      'Docs https://docs.google.com/document/d/xyz/edit#heading=h.1',
      'Tree https://github.com/acme/api/tree/main/docs',
      'Wiki https://github.com/acme/api/wiki/Limits',
      'Other repo https://github.com/acme/web/blob/main/docs/spec.md',
      'Image https://user-images.githubusercontent.com/1/shot.png and https://example.com/pic.png',
    ].join('\n');
    const { docs, unavailable } = parseDocLinks(body, REPO);
    expect(docs).toEqual([]);
    expect(unavailable).toEqual([
      { kind: 'linked_issue', ref: 'https://acme.atlassian.net/browse/PAY-12', reason: 'not a GitHub link' },
      { kind: 'plan', ref: 'https://www.notion.so/acme/Rate-limit-plan-abc123', reason: 'not a GitHub link' },
      { kind: 'spec', ref: 'https://docs.google.com/document/d/xyz/edit', reason: 'not a GitHub link' },
      { kind: 'spec', ref: 'https://github.com/acme/api/tree/main/docs', reason: 'directory link' },
      { kind: 'spec', ref: 'https://github.com/acme/api/wiki/Limits', reason: 'wiki page' },
      { kind: 'spec', ref: 'https://github.com/acme/web/blob/main/docs/spec.md', reason: 'cross-repo link' },
    ]);
  });

  it('rejects path traversal and absolute paths', () => {
    const { docs } = parseDocLinks('See ../secrets.md, docs/../../x.md and /etc/passwd.md', REPO);
    expect(docs).toEqual([]);
  });
});

describe('capIntent', () => {
  it('caps summary length, list sizes and item length; drops blanks and duplicates', () => {
    const many = Array.from({ length: 20 }, (_, i) => `item ${i}`);
    const capped = capIntent({
      summary: 'x'.repeat(2000),
      in_scope: ['a', 'A', ' ', ...many],
      out_of_scope: ['y'.repeat(500)],
      confidence: 'high',
      missing_context: many,
    });
    expect(capped.summary.length).toBe(600);
    expect(capped.in_scope).toHaveLength(10);
    expect(capped.in_scope[0]).toBe('a');
    expect(capped.in_scope[1]).toBe('item 0');
    expect(capped.out_of_scope[0]!.length).toBe(200);
    expect(capped.missing_context).toHaveLength(10);
    expect(capped.confidence).toBe('high');
  });
});

describe('finalConfidence', () => {
  it('never raises the model confidence', () => {
    expect(finalConfidence('medium', { hasDescription: true, fetchedContext: 3, unavailable: 0 })).toBe('medium');
  });
  it('no description and no fetched issue/doc → low', () => {
    expect(finalConfidence('high', { hasDescription: false, fetchedContext: 0, unavailable: 0 })).toBe('low');
    expect(finalConfidence('high', { hasDescription: false, fetchedContext: 1, unavailable: 0 })).toBe('high');
  });
  it('each unavailable source lowers one level', () => {
    expect(finalConfidence('high', { hasDescription: true, fetchedContext: 0, unavailable: 1 })).toBe('medium');
    expect(finalConfidence('high', { hasDescription: true, fetchedContext: 0, unavailable: 5 })).toBe('low');
  });
});

describe('mergeMissingContext', () => {
  it('lists unavailable sources first, then the model, deduplicated', () => {
    const merged = mergeMissingContext(['The ticket text', 'The ticket text'], [
      { kind: 'linked_issue', ref: 'https://acme.atlassian.net/browse/PAY-12', reason: 'not a GitHub link' },
    ]);
    expect(merged).toEqual([
      'linked issue https://acme.atlassian.net/browse/PAY-12 could not be read (not a GitHub link)',
      'The ticket text',
    ]);
  });
});

describe('isStale / scopeFilterApplies', () => {
  const record = (over: Partial<PrIntentRecord> = {}): PrIntentRecord => ({
    pr_id: 'p1',
    head_sha: 'abc',
    summary: 's',
    in_scope: [],
    out_of_scope: [],
    confidence: 'high',
    sources: [],
    missing_context: [],
    provider: 'openrouter',
    model: 'm',
    derived_at: '2026-11-30T00:00:00.000Z',
    trace: null,
    ...over,
  });

  it('is stale when the head moved, and always for pre-M3 rows (empty head)', () => {
    expect(isStale('abc', 'abc')).toBe(false);
    expect(isStale('abc', 'def')).toBe(true);
    expect(isStale('', 'def')).toBe(true);
    expect(isStale('abc', null)).toBe(false);
  });

  it('filters only with a fresh, medium/high-confidence intent', () => {
    expect(scopeFilterApplies({ record: record(), stale: false, reused: true })).toBe(true);
    expect(scopeFilterApplies({ record: record(), stale: true, reused: true })).toBe(false);
    expect(scopeFilterApplies({ record: record({ confidence: 'low' }), stale: false, reused: false })).toBe(false);
  });

  it('runTraceIntent records the filter result and the call only when derived in this run', () => {
    const finding = {
      id: 'f',
      severity: 'WARNING' as const,
      category: 'style' as const,
      title: 'Naming',
      file: 'a.ts',
      start_line: 3,
      end_line: 3,
      rationale: 'r',
      confidence: 0.5,
    };
    const trace = {
      call: 'intent_classifier' as const,
      provider: 'openrouter',
      model: 'm',
      parts: [],
      tokens_in: 1,
      tokens_out: 1,
      cost_usd: null,
      attempts: 1,
      duration_ms: 1,
      sources: [],
      confidence: 'high' as const,
    };
    const ti = runTraceIntent(
      { record: record({ trace }), stale: false, reused: false },
      { applied: true, dropped: [{ finding }], collapsed: [] },
    );
    expect(ti.call).toEqual(trace);
    expect(ti.scope_filter).toEqual({
      applied: true,
      dropped: [{ title: 'Naming', file: 'a.ts', line: 3, severity: 'WARNING' }],
      collapsed: [],
    });
    const reused = runTraceIntent(
      { record: record({ trace }), stale: false, reused: true },
      { applied: false, dropped: [], collapsed: [] },
    );
    expect(reused.call).toBeNull();
  });
});

describe('partsWithTokens / classifierLogLine', () => {
  it('shares the token total by character share and renders sizes only', () => {
    const parts = partsWithTokens(
      [
        { name: 'system', chars: 300 },
        { name: 'files', chars: 100 },
      ],
      100,
    );
    expect(parts).toEqual([
      { name: 'system', chars: 300, tokens_est: 75 },
      { name: 'files', chars: 100, tokens_est: 25 },
    ]);
    const line = classifierLogLine({
      provider: 'openrouter',
      model: 'google/gemini-2.5-flash-lite',
      parts,
      tokens_in: 120,
      tokens_out: 40,
      cost_usd: 0.00003,
      attempts: 1,
      duration_ms: 812,
      sources: [{ kind: 'description', ref: '#7', status: 'fetched' }],
      confidence: 'medium',
    });
    expect(line).toContain('intent_classifier call: openrouter/google/gemini-2.5-flash-lite');
    expect(line).toContain('system=300, files=100');
    expect(line).toContain('~100 tokens est');
    expect(line).toContain('tokens 120 in / 40 out');
    expect(line).toContain('description #7 fetched');
  });
});
