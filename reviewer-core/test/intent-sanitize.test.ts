import { describe, expect, it } from 'vitest';
import { IntentClassification } from '@devdigest/shared';
import { sanitizeClassification } from '../src/intent/sanitize.js';

const base = { intent: 'x', in_scope: [], out_of_scope: [], confidence: 0.5 };
const run = (risk_areas: unknown) =>
  sanitizeClassification({ ...base, risk_areas } as IntentClassification);

describe('sanitizeClassification risk_areas.kind', () => {
  it('keeps valid kinds', () => {
    expect(run([{ label: 'A', kind: 'auth' }]).risk_areas).toEqual([{ label: 'A', kind: 'auth' }]);
  });

  it('falls back to "other" for invalid kinds', () => {
    expect(run([{ label: 'A', kind: 'unknown' }, { label: 'B' }]).risk_areas).toEqual([
      { label: 'A', kind: 'other' },
      { label: 'B', kind: 'other' },
    ]);
  });

  it('dedupes after normalising kind', () => {
    const out = run([
      { label: 'Same', kind: 'bogus' },
      { label: 'same', kind: 'other' },
    ]);
    expect(out.risk_areas).toEqual([{ label: 'Same', kind: 'other' }]);
  });

  it('result satisfies the contract', () => {
    const out = run([{ label: 'A', kind: 'nope' }, { label: 'B', kind: 'data' }]);
    expect(IntentClassification.safeParse(out).success).toBe(true);
  });
});
