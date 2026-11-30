import { describe, it, expect } from 'vitest';
import { extractIssueRefs } from '../src/modules/intent/helpers.js';

const refs = (body: string, title = '') =>
  extractIssueRefs({ title, body, owner: 'acme', repo: 'app', ownNumber: 999 });
const direct = (body: string) => refs(body).map((r) => [r.number, r.direct]);

describe('extractIssueRefs direct classification', () => {
  it.each([
    ['Fixes #123', true],
    ['fixes: #123', true],
    ['CLOSES #123', true],
    ['Resolved #123', true],
    ['Closes acme/app#123', true],
    ['See #123', false],
    ['closing #123', false],
    ['prefix #123', false],
  ])('%s -> direct=%s', (body, d) => {
    expect(refs(body)[0]!.direct).toBe(d);
  });

  it.each([
    'This does not fix #123',
    'Will not close #123',
    'does not resolve #123',
    "doesn't fix #123",
    'This didn’t close #123',
    'Does NOT fix: #123',
    'cannot fully fix #123',
    'never closes #123',
  ])('negated "%s" is not direct', (body) => {
    expect(refs(body)[0]!.direct).toBe(false);
  });

  it('a negation does not leak to a later, separate sentence', () => {
    expect(direct('Does not fix the cache. Fixes #5')).toEqual([[5, true]]);
  });

  it('cross-repo refs and negation', () => {
    const [r] = refs('Closes other/repo#15');
    expect(r).toMatchObject({ owner: 'other', repo: 'repo', number: 15, direct: true });
    expect(refs('Does not close other/repo#15')[0]!.direct).toBe(false);
  });

  it('lists: only the ref right after the keyword is direct (documented limitation)', () => {
    expect(direct('Fixes #1 and #2')).toEqual([[1, true], [2, false]]);
    expect(direct('Fixes #1, #2, and #3')).toEqual([[1, true], [2, false], [3, false]]);
  });

  it('duplicates: a later direct mention upgrades the earlier one', () => {
    expect(direct('See #7. Fixes #7')).toEqual([[7, true]]);
    expect(direct('Does not fix #7. See #7')).toEqual([[7, false]]);
  });

  it('negated ref does not displace a real direct ref under MAX_ISSUES', () => {
    const body = 'Not fix #1, will not close #2, does not fix #3.\nSee #4. Fixes #5';
    const out = refs(body);
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ number: 5, direct: true });
  });
});
