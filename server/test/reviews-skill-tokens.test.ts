import { describe, it, expect } from 'vitest';
import { renderSkillBlock } from '@devdigest/reviewer-core';
import { skillTokenStats } from '../src/modules/reviews/helpers.js';

const count = (text: string) => text.length;

describe('skillTokenStats', () => {
  it('no skills → null detail and tokens (trace shows no Skills section)', () => {
    expect(skillTokenStats([], null, count)).toEqual({ skills_detail: null, skills_tokens: null });
  });

  it('counts each rendered block (as the model sees it) and the whole section, in order', () => {
    const blocks = [
      { id: 's1', name: 'edge-cases', description: 'Flag edges.', body: 'Body A', version: 2 },
      { id: 's2', name: 'flaky-tests', description: '', body: 'Body B', version: 1 },
    ];
    const assembled = blocks.map(renderSkillBlock).join('\n\n');
    const res = skillTokenStats(blocks, assembled, count);
    expect(res.skills_detail).toEqual([
      { id: 's1', name: 'edge-cases', version: 2, tokens: renderSkillBlock(blocks[0]!).length },
      { id: 's2', name: 'flaky-tests', version: 1, tokens: renderSkillBlock(blocks[1]!).length },
    ]);
    expect(res.skills_tokens).toBe(assembled.length);
  });
});
