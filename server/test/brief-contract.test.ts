/**
 * M5 PR Brief — shared contract (server AC-8, AC-34).
 * TDD: fails until S1 reshapes `PrBrief` and adds `ReviewFocusItem` / `BriefResponse`.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PrBrief, BriefResponse, ReviewFocusItem } from '@devdigest/shared';

const BRIEF = {
  summary: 'Adds a partial refunds endpoint.',
  risks: [
    {
      kind: 'api_contract',
      title: 'New public route',
      explanation: 'The route accepts an amount with no upper bound check in the router.',
      severity: 'high' as const,
      file_refs: ['src/api/refunds.ts:12'],
    },
  ],
  review_focus: [{ file: 'src/app.ts', line: 7, reason: 'Registers the route' }],
  head_sha: 'b4e83c0f9a21',
  generated_at: '2026-12-06T10:00:00.000Z',
  provider: 'openai',
  model: 'gpt-4.1',
  missing: ['intent:not_computed'],
  trimmed: [] as string[],
};

describe('brief contract', () => {
  it('server AC-34: a full PrBrief and a BriefResponse (stored and empty) parse', () => {
    expect(PrBrief.parse(BRIEF)).toEqual(BRIEF);
    expect(BriefResponse.parse({ brief: BRIEF, stale: true }).stale).toBe(true);
    expect(BriefResponse.parse({ brief: null, stale: false })).toEqual({ brief: null, stale: false });
  });

  it('server AC-34: a non-integer focus line fails', () => {
    expect(ReviewFocusItem.safeParse({ file: 'a.ts', line: 1.5, reason: 'x' }).success).toBe(false);
    expect(PrBrief.safeParse({ ...BRIEF, review_focus: [{ file: 'a.ts', line: 1.5, reason: 'x' }] }).success).toBe(
      false,
    );
  });

  it('server AC-34: both vendored copies of brief.ts are byte-identical', () => {
    const server = readFileSync(
      path.resolve(__dirname, '../src/vendor/shared/contracts/brief.ts'),
      'utf8',
    );
    const client = readFileSync(
      path.resolve(__dirname, '../../client/src/vendor/shared/contracts/brief.ts'),
      'utf8',
    );
    expect(client).toBe(server);
  });

  it('server AC-8: missing and trimmed are plain string lists, so an unknown value parses', () => {
    const parsed = PrBrief.parse({ ...BRIEF, missing: ['other:new'], trimmed: ['specs', 'blast_symbols'] });
    expect(parsed.missing).toEqual(['other:new']);
    expect(parsed.trimmed).toEqual(['specs', 'blast_symbols']);
  });

  it('server AC-8: the old intent / blast / history keys are not carried into the parsed brief', () => {
    const parsed = PrBrief.parse({
      ...BRIEF,
      intent: { anything: true },
      blast: { anything: true },
      history: { history: [] },
    }) as Record<string, unknown>;
    expect(parsed).not.toHaveProperty('intent');
    expect(parsed).not.toHaveProperty('blast');
    expect(parsed).not.toHaveProperty('history');
  });

  it('server AC-8: an old-shaped payload (intent, blast, risks, history) is not a PrBrief', () => {
    const old = { intent: {}, blast: {}, risks: { risks: [] }, history: { history: [] } };
    expect(PrBrief.safeParse(old).success).toBe(false);
  });
});
