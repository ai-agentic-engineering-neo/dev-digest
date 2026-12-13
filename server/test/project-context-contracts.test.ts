/**
 * M5 project context — trace and listing contracts (server AC-21, AC-22, AC-23).
 * TDD: fails until the contracts (S5) and `buildRunTrace` (S8) carry the new shape.
 */
import { describe, it, expect } from 'vitest';
import { ContextListing, RunTrace } from '@devdigest/shared';
import { buildRunTrace } from '../src/platform/trace-builder.js';

const STATS = { duration_ms: 10, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0 passed' };

const ENTRIES = [
  { path: 'docs/a.md', source: 'agent', tokens: 120, status: 'read' as const },
  { path: 'docs/b.md', source: 'Security Skill', tokens: 0, status: 'missing' as const },
  { path: 'docs/c.md', source: 'agent', tokens: 0, status: 'no_clone' as const },
  { path: 'docs/d.md', source: 'agent', tokens: 9000, status: 'over_budget' as const },
];

function input(extra: Record<string, unknown> = {}) {
  return {
    config: { agent: 'Reviewer', model: 'gpt-4.1' },
    stats: STATS,
    promptAssembly: { system: 's', user: 'u' },
    toolCalls: [],
    rawOutput: '{}',
    memoryPulled: [],
    specsRead: ENTRIES,
    log: [],
    ...extra,
  };
}

describe('buildRunTrace with project context', () => {
  it('keeps one specs_read entry per status and the clone commit', () => {
    const trace = buildRunTrace(input({ contextCommit: 'abc123' }));
    expect(trace.specs_read).toEqual(ENTRIES);
    expect(trace.context_commit).toBe('abc123');
  });

  it('records a null commit when none is given', () => {
    expect(buildRunTrace(input()).context_commit).toBeNull();
  });
});

describe('RunTrace specs_read', () => {
  const base = {
    config: { agent: 'Reviewer', model: 'gpt-4.1' },
    stats: STATS,
    prompt_assembly: { system: 's', user: 'u' },
    tool_calls: [],
    raw_output: '{}',
    memory_pulled: [],
    log: [],
  };

  it('still parses a pre-M5 trace holding a list of strings', () => {
    const trace = RunTrace.parse({ ...base, specs_read: ['specs/a.md'] });
    expect(trace.specs_read).toEqual(['specs/a.md']);
    expect(trace.context_commit).toBeUndefined();
  });

  it('rejects an entry with an unknown status', () => {
    const bad = { path: 'a.md', source: 'agent', tokens: 1, status: 'unknown' };
    expect(() => RunTrace.parse({ ...base, specs_read: [bad] })).toThrow();
  });
});

const DOC = {
  path: 'docs/a.md',
  type: 'doc',
  title: 'A',
  size_bytes: 10,
  tokens: 3,
  used_by: [] as { id: string; name: string }[],
  used_by_count: 0,
};

describe('ContextListing', () => {
  it('parses a no_clone listing', () => {
    const listing = {
      documents: [DOC],
      truncated: false,
      reason: 'no_clone',
      globs: ['**/INSIGHTS.md'],
    };
    expect(() => ContextListing.parse(listing)).not.toThrow();
  });

  it('keeps used_by and its count on a document', () => {
    const doc = { ...DOC, used_by: [{ id: 'a1', name: 'Alpha' }], used_by_count: 1 };
    const parsed = ContextListing.parse({ documents: [doc], truncated: false, reason: null, globs: [] });
    expect(parsed.documents[0]).toMatchObject({ used_by: [{ id: 'a1', name: 'Alpha' }], used_by_count: 1 });
  });

  it('rejects a document without used_by', () => {
    const { used_by: _omit, ...bare } = DOC;
    expect(() =>
      ContextListing.parse({ documents: [bare], truncated: false, reason: null, globs: [] }),
    ).toThrow();
  });
});
