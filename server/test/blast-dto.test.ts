/**
 * Blast http ring: `toBlastDto` turns the domain map into the snake_case wire shape, and the shared
 * `BlastRadius` contract (what the route's `response` schema runs) must keep every field.
 * Before the contract gains `degraded`, `reason` and `indexed_sha`, `parse` strips them.
 */
import { describe, it, expect } from 'vitest';
import { BlastRadius } from '@devdigest/shared';
import { toBlastDto } from '../src/modules/blast/http/dto.js';
import { mapBlast, type FlatBlast } from '../src/modules/blast/domain/blast-map.js';

const FLAT: FlatBlast = {
  changedSymbols: [
    { file: 'src/helpers.ts', name: 'helper', kind: 'function' },
    { file: 'src/lonely.ts', name: 'lonely', kind: 'class' },
  ],
  callers: [
    { file: 'src/a.ts', symbol: 'runA', viaSymbol: 'helper', line: 10, rank: 2 },
    { file: 'src/b.ts', symbol: 'runB', viaSymbol: 'helper', line: 20, rank: 1 },
  ],
  impactedEndpoints: ['GET /x'],
  factsByFile: {
    'src/a.ts': { endpoints: ['GET /x'], crons: ['nightly'] },
    'src/b.ts': { endpoints: [], crons: [] },
  },
  degraded: true,
  reason: 'index_partial',
  indexedSha: 'abc',
};

describe('toBlastDto', () => {
  it('renames to the snake_case wire shape', () => {
    const dto = toBlastDto(mapBlast(FLAT));

    expect(dto.changed_symbols).toEqual([
      { file: 'src/helpers.ts', name: 'helper', kind: 'function' },
      { file: 'src/lonely.ts', name: 'lonely', kind: 'class' },
    ]);
    expect(dto.downstream).toEqual([
      {
        symbol: 'helper',
        callers: [
          { name: 'runA', file: 'src/a.ts', line: 10 },
          { name: 'runB', file: 'src/b.ts', line: 20 },
        ],
        endpoints_affected: ['GET /x'],
        crons_affected: ['nightly'],
        rank: 2,
      },
    ]);
    expect(dto.summary).toBe('2 changed symbols · 2 callers · 1 endpoint · 1 cron');
  });

  it('survives BlastRadius.parse with degraded, reason and indexed_sha intact', () => {
    const parsed = BlastRadius.parse(toBlastDto(mapBlast(FLAT)));

    expect(parsed).toMatchObject({
      degraded: true,
      reason: 'index_partial',
      indexed_sha: 'abc',
    });
    expect(parsed.downstream[0]!.callers[0]).toEqual({ name: 'runA', file: 'src/a.ts', line: 10 });
  });

  it('keeps degraded=false for a full index and omits the reason', () => {
    const parsed = BlastRadius.parse(
      toBlastDto(mapBlast({ ...FLAT, degraded: false, reason: undefined, indexedSha: 'def' })),
    );
    expect(parsed.degraded).toBe(false);
    expect(parsed.reason).toBeUndefined();
    expect(parsed.indexed_sha).toBe('def');
  });

  // AC-B2 (item 22): `rank` is the highest rank among the group's callers.
  it('writes the group rank into the wire shape (AC-B2)', () => {
    const dto = toBlastDto(mapBlast(FLAT));
    expect((dto.downstream[0] as { rank?: number }).rank).toBe(2);
  });

  it('keeps downstream sorted by rank, highest first, in the wire shape (AC-B2)', () => {
    const dto = toBlastDto(
      mapBlast({
        changedSymbols: [
          { file: 'src/h.ts', name: 'low', kind: 'function' },
          { file: 'src/h.ts', name: 'high', kind: 'function' },
        ],
        callers: [
          { file: 'src/a.ts', symbol: 'runA', viaSymbol: 'low', line: 1, rank: 1 },
          { file: 'src/b.ts', symbol: 'runB', viaSymbol: 'high', line: 2, rank: 7 },
        ],
        impactedEndpoints: [],
      }),
    );
    expect(dto.downstream.map((g) => g.symbol)).toEqual(['high', 'low']);
  });

  it('survives BlastRadius.parse with the group rank intact (AC-B2)', () => {
    const parsed = BlastRadius.parse(toBlastDto(mapBlast(FLAT)));
    expect((parsed.downstream[0] as { rank?: number }).rank).toBe(2);
  });

  it('rejects a reason outside the documented set', () => {
    expect(() =>
      BlastRadius.parse({ ...toBlastDto(mapBlast(FLAT)), reason: 'because' }),
    ).toThrow();
  });
});
