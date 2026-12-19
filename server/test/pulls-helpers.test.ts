/**
 * PR-list rollup helpers (`modules/pulls/helpers.ts`) — the pure derivation that
 * decides each PR's review STATUS and tallies its FINDINGS for the list. The DB
 * `status` column holds GitHub's merge state; the review status
 * (needs_review / reviewed / stale) is derived here from head vs lastReviewedSha
 * + age, so it gets unit coverage independent of the route's queries.
 */
import { describe, it, expect } from 'vitest';
import {
  deriveReviewStatus,
  pickLatestRoundReviewIds,
  rollupSeverities,
  STALE_DAYS,
} from '../src/modules/pulls/helpers.js';

const DAY = 86_400_000;
const now = Date.UTC(2026, 5, 11);

describe('deriveReviewStatus', () => {
  it('needs_review when never reviewed, or when head moved since the last review', () => {
    expect(
      deriveReviewStatus({ ghStatus: 'open', lastReviewedSha: null, headSha: 'abc', updatedAt: new Date(now), now }),
    ).toBe('needs_review');
    expect(
      deriveReviewStatus({ ghStatus: 'open', lastReviewedSha: 'old', headSha: 'abc', updatedAt: new Date(now), now }),
    ).toBe('needs_review');
  });

  it('reviewed when the current head was reviewed and the PR is recent', () => {
    expect(
      deriveReviewStatus({ ghStatus: 'open', lastReviewedSha: 'abc', headSha: 'abc', updatedAt: new Date(now - DAY), now }),
    ).toBe('reviewed');
  });

  it('stale when the current head was reviewed but the PR is older than STALE_DAYS', () => {
    expect(
      deriveReviewStatus({
        ghStatus: 'open',
        lastReviewedSha: 'abc',
        headSha: 'abc',
        updatedAt: new Date(now - (STALE_DAYS + 1) * DAY),
        now,
      }),
    ).toBe('stale');
  });

  it('keeps merged/closed regardless of review state', () => {
    expect(
      deriveReviewStatus({ ghStatus: 'merged', lastReviewedSha: null, headSha: 'abc', updatedAt: null, now }),
    ).toBe('merged');
    expect(
      deriveReviewStatus({ ghStatus: 'closed', lastReviewedSha: 'abc', headSha: 'abc', updatedAt: new Date(now), now }),
    ).toBe('closed');
  });
});

describe('rollupSeverities', () => {
  it('tallies findings into critical / warning / suggestion buckets (ignores unknown)', () => {
    expect(
      rollupSeverities([
        { severity: 'CRITICAL' },
        { severity: 'CRITICAL' },
        { severity: 'WARNING' },
        { severity: 'SUGGESTION' },
        { severity: 'WEIRD' },
      ]),
    ).toEqual({ critical: 2, warning: 1, suggestion: 1 });
  });

  it('is all-zero for no findings', () => {
    expect(rollupSeverities([])).toEqual({ critical: 0, warning: 0, suggestion: 0 });
  });
});

describe('pickLatestRoundReviewIds', () => {
  it('keeps the newest review per (PR, agent) from newest-first rows', () => {
    expect(
      pickLatestRoundReviewIds([
        { id: 'r4', prId: 'pr1', agentId: 'sec' }, // latest sec on pr1
        { id: 'r3', prId: 'pr1', agentId: 'perf' }, // latest perf on pr1
        { id: 'r2', prId: 'pr1', agentId: 'sec' }, // older sec re-run → skipped
        { id: 'r1', prId: 'pr2', agentId: 'sec' }, // same agent, other PR → kept
      ]),
    ).toEqual(['r4', 'r3', 'r1']);
  });

  it('groups reviews of deleted agents (null agent_id) as one agent per PR', () => {
    expect(
      pickLatestRoundReviewIds([
        { id: 'r2', prId: 'pr1', agentId: null },
        { id: 'r1', prId: 'pr1', agentId: null },
      ]),
    ).toEqual(['r2']);
  });

  it('returns nothing for no reviews', () => {
    expect(pickLatestRoundReviewIds([])).toEqual([]);
  });
});
