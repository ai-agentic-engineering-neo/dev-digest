import { describe, it, expect } from 'vitest';
import { estimateTokens, formatSkillBlock } from '../src/modules/reviews/helpers.js';
import { findDuplicateIds } from '../src/modules/agents/helpers.js';

describe('formatSkillBlock', () => {
  it('renders the heading, description and body', () => {
    const block = formatSkillBlock({
      name: 'edge-cases',
      description: 'Flag missing edge cases.',
      body: '  Check empty input.\n',
      version: 2,
    });

    expect(block).toBe('### edge-cases\nFlag missing edge cases.\n\nCheck empty input.');
  });

  it('leaves the description line out when it is empty', () => {
    const block = formatSkillBlock({ name: 'flaky-tests', description: '  ', body: 'No sleeps.', version: 1 });

    expect(block).toBe('### flaky-tests\n\nNo sleeps.');
  });
});

describe('estimateTokens', () => {
  it('counts about four characters per token', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcdefgh')).toBe(2);
    expect(estimateTokens('abcdefghi')).toBe(3);
  });
});

describe('findDuplicateIds', () => {
  it('lists each repeated id once', () => {
    expect(findDuplicateIds(['a', 'b', 'a', 'c', 'a', 'b'])).toEqual(['a', 'b']);
    expect(findDuplicateIds(['a', 'b'])).toEqual([]);
  });
});
