/**
 * M5 project context in a run — pure rules (server AC-17, AC-20, AC-24).
 * TDD: fails until S8 adds them to reviews/domain.ts and constants.ts.
 */
import { describe, it, expect } from 'vitest';
import {
  effectiveContextDocs,
  applyContextBudget,
  projectContextLogLine,
} from '../src/modules/reviews/domain.js';
import { PROJECT_CONTEXT_MAX_TOKENS } from '../src/modules/reviews/constants.js';

describe('effectiveContextDocs', () => {
  it('lists agent documents first, then skill groups, first occurrence wins', () => {
    const docs = effectiveContextDocs(['a.md', 'b.md'], [{ source: 'Skill X', paths: ['b.md', 'c.md'] }]);
    expect(docs).toEqual([
      { path: 'a.md', source: 'agent' },
      { path: 'b.md', source: 'agent' },
      { path: 'c.md', source: 'Skill X' },
    ]);
  });

  it('keeps group order across skills', () => {
    const docs = effectiveContextDocs(
      [],
      [
        { source: 'S1', paths: ['x.md'] },
        { source: 'S2', paths: ['x.md', 'y.md'] },
      ],
    );
    expect(docs.map((d) => `${d.path}:${d.source}`)).toEqual(['x.md:S1', 'y.md:S2']);
  });

  it('returns an empty list with no input', () => {
    expect(effectiveContextDocs([], [])).toEqual([]);
  });
});

describe('applyContextBudget', () => {
  const doc = (path: string, tokens: number, status: 'read' | 'missing' | 'no_clone' = 'read') => ({
    path,
    source: 'agent',
    tokens,
    status,
  });

  it('has an 8000-token budget', () => {
    expect(PROJECT_CONTEXT_MAX_TOKENS).toBe(8000);
  });

  it('leaves out a document over the budget and tries the next one', () => {
    const out = applyContextBudget([doc('a', 5000), doc('b', 4000), doc('c', 2000)], 8000);
    expect(out.map((e) => e.status)).toEqual(['read', 'over_budget', 'read']);
    expect(out[1]?.tokens).toBe(4000);
  });

  it('counts exactly the budget as read', () => {
    const out = applyContextBudget([doc('a', 5000), doc('b', 3000)], 8000);
    expect(out.map((e) => e.status)).toEqual(['read', 'read']);
  });

  it('keeps missing and no_clone with zero tokens and no budget use', () => {
    const out = applyContextBudget(
      [doc('a', 50, 'missing'), doc('b', 70, 'no_clone'), doc('c', 8000)],
      8000,
    );
    expect(out.map((e) => [e.status, e.tokens])).toEqual([
      ['missing', 0],
      ['no_clone', 0],
      ['read', 8000],
    ]);
  });
});

describe('projectContextLogLine', () => {
  it('counts read documents, their tokens and everything left out', () => {
    const line = projectContextLogLine([
      { path: 'a', source: 'agent', tokens: 100, status: 'read' },
      { path: 'b', source: 'agent', tokens: 217, status: 'read' },
      { path: 'c', source: 'agent', tokens: 0, status: 'missing' },
    ]);
    expect(line).toBe('Project context: 2 read, 317 tokens, 1 left out');
  });

  it('says so when no document is attached', () => {
    expect(projectContextLogLine([])).toBe('No project context attached for this repository');
  });
});
