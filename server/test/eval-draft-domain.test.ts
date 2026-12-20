// Covers:
// - AC-1/AC-2 draftFromFinding: accepted -> must_find/active, dismissed -> must_not_flag/draft
// - AC-8 caseStatusOnCreate: a dismissed source forces draft
// - patchToUnifiedDiff builds a diff the parser and validateCase accept
import { describe, it, expect } from 'vitest';
import type { FindingRecord } from '@devdigest/shared';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';
import {
  caseStatusOnCreate,
  draftFromFinding,
  patchToUnifiedDiff,
  validateCase,
} from '../src/modules/eval/domain.js';

const PATCH = '@@ -1,1 +1,2 @@\n keep\n+added';

const finding = (over: Partial<FindingRecord> = {}): FindingRecord => ({
  id: '11111111-1111-4111-8111-111111111111',
  review_id: 'r1',
  severity: 'WARNING',
  category: 'bug',
  title: 'Bad thing',
  file: 'src/a.ts',
  start_line: 2,
  end_line: 2,
  rationale: 'why',
  confidence: 0.9,
  accepted_at: '2026-01-01T00:00:00Z',
  dismissed_at: null,
  ...over,
});

describe('patchToUnifiedDiff', () => {
  it('wraps a patch in file headers that parse and validate', () => {
    const diff = patchToUnifiedDiff('src/a.ts', PATCH);
    expect(parseUnifiedDiff(diff).files[0]?.path).toBe('src/a.ts');
    expect(
      validateCase({ input_diff: diff, expected_output: [{ file: 'src/a.ts', start_line: 2 }] }, parseUnifiedDiff),
    ).toBeNull();
  });
});

describe('draftFromFinding', () => {
  const base = { prTitle: 'PR', prBody: null, patch: PATCH, agentId: 'agent-1' };

  it('AC-1: an accepted finding is a must_find active draft with one expectation', () => {
    const d = draftFromFinding({ ...base, finding: finding() });
    expect(d).toMatchObject({
      kind: 'must_find',
      status: 'active',
      owner_id: 'agent-1',
      source_finding_id: finding().id,
      input_meta: { title: 'PR', body: '' },
    });
    expect(d.expected_output).toEqual([
      { file: 'src/a.ts', start_line: 2, end_line: 2, severity: 'WARNING', category: 'bug', title: 'Bad thing' },
    ]);
  });

  it('AC-2: a dismissed finding is a must_not_flag draft', () => {
    const d = draftFromFinding({
      ...base,
      finding: finding({ accepted_at: null, dismissed_at: '2026-01-01T00:00:00Z' }),
    });
    expect(d).toMatchObject({ kind: 'must_not_flag', status: 'draft' });
  });

  it('cuts the name to 200 characters', () => {
    const d = draftFromFinding({ ...base, finding: finding({ title: 'x'.repeat(300) }) });
    expect(d.name).toHaveLength(200);
  });
});

describe('caseStatusOnCreate', () => {
  it('AC-8: a dismissed source is stored as draft whatever the body says', () => {
    expect(caseStatusOnCreate({ status: 'active' }, true)).toBe('draft');
  });
  it('AC-9: a manual case keeps the given status, default active', () => {
    expect(caseStatusOnCreate({ status: 'draft' }, false)).toBe('draft');
    expect(caseStatusOnCreate({}, false)).toBe('active');
  });
});

describe('seeded eval cases', () => {
  it('AC-48: every seeded case passes diff and expectation validation, with the required mix', async () => {
    const { SEED_EVAL_CASES } = await import('../src/db/seed-evals.js');
    expect(SEED_EVAL_CASES.filter((c) => c.kind === 'must_find').length).toBeGreaterThanOrEqual(5);
    expect(SEED_EVAL_CASES.filter((c) => c.kind === 'must_not_flag').length).toBeGreaterThanOrEqual(3);
    for (const c of SEED_EVAL_CASES) {
      expect(validateCase(c, parseUnifiedDiff), c.name).toBeNull();
    }
  });
});
