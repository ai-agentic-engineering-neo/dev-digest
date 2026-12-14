import { describe, it, expect } from 'vitest';
import { blockersFromCounts, mapRunStatus, parseArtifact, shouldSkipRun, toAgentRunStatus } from './ingest.js';

const ok = (o: object) => ({
  status: 'ok' as const,
  content: JSON.stringify({ findings_count: 2, cost_usd: 0.1, agent: 'A', ...o }),
});

describe('parseArtifact', () => {
  it('accepts a valid artifact for the expected agent', () => {
    const r = parseArtifact(ok({}), 'A');
    // REQ-47.
    expect(r.ok).toBe(true);
  });

  it.each([
    ['missing', { status: 'missing' as const }],
    ['too_large', { status: 'too_large' as const }],
    ['not_text', { status: 'not_text' as const }],
    ['malformed', { status: 'ok' as const, content: '{nope' }],
    ['wrong shape', { status: 'ok' as const, content: '{"agent":"A"}' }],
  ])('rejects %s artifacts', (_n, input) => {
    // REQ-48.
    expect(parseArtifact(input, 'A').ok).toBe(false);
  });

  it('rejects an artifact of another agent', () => {
    // REQ-49.
    expect(parseArtifact(ok({ agent: 'B' }), 'A').ok).toBe(false);
  });

  it('rejects when the installation has no stored name', () => {
    // Nothing to compare against means invalid.
    expect(parseArtifact(ok({}), null).ok).toBe(false);
  });
});

describe('mapRunStatus', () => {
  const valid = parseArtifact(ok({}), 'A');
  const empty = parseArtifact(ok({ findings_count: 0 }), 'A');
  const bad = parseArtifact({ status: 'missing' }, 'A');

  it('is running until the GitHub run completes', () => {
    // REQ-50.
    expect(mapRunStatus({ status: 'in_progress', conclusion: null }, null)).toBe('running');
  });
  it('is no_findings / succeeded for a successful run with a valid artifact', () => {
    expect(mapRunStatus({ status: 'completed', conclusion: 'success' }, empty)).toBe('no_findings');
    expect(mapRunStatus({ status: 'completed', conclusion: 'success' }, valid)).toBe('succeeded');
  });
  it('is failed for failure conclusions and for success without a valid artifact', () => {
    for (const c of ['failure', 'timed_out', 'startup_failure']) {
      expect(mapRunStatus({ status: 'completed', conclusion: c }, valid)).toBe('failed');
    }
    expect(mapRunStatus({ status: 'completed', conclusion: 'success' }, bad)).toBe('failed');
  });
});

describe('misc mappers', () => {
  it('skips skipped and cancelled runs only', () => {
    // REQ-51.
    expect(shouldSkipRun({ conclusion: 'skipped' })).toBe(true);
    expect(shouldSkipRun({ conclusion: 'cancelled' })).toBe(true);
    expect(shouldSkipRun({ conclusion: 'failure' })).toBe(false);
    expect(shouldSkipRun({ conclusion: null })).toBe(false);
  });

  it('counts blockers per gate policy', () => {
    const c = { critical: 1, warning: 2, suggestion: 4 };
    // REQ-52: mirrors reviewer-core countBlockers.
    expect(blockersFromCounts(c, 'never')).toBe(0);
    expect(blockersFromCounts(c, 'critical')).toBe(1);
    expect(blockersFromCounts(c, 'warning')).toBe(3);
    expect(blockersFromCounts(c, 'any')).toBe(7);
  });

  it('maps ci status to agent run status', () => {
    // Only failed stays failed.
    expect(toAgentRunStatus('failed')).toBe('failed');
    expect(toAgentRunStatus('no_findings')).toBe('done');
  });
});
