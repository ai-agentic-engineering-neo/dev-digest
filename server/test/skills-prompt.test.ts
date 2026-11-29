/** Rendering an agent's linked skills into prompt blocks (reviews/domain). */
import { describe, it, expect } from 'vitest';
import { assemblePrompt } from '@devdigest/reviewer-core';
import { renderSkillBlock, renderSkills } from '../src/modules/_shared/skills-prompt.js';

const skill = (name: string, enabled = true) => ({
  id: `id-${name}`,
  name,
  description: `Use for ${name}.`,
  body: `Body of ${name}.`,
  enabled,
});

describe('renderSkills', () => {
  it('renders name, directive description and body', () => {
    expect(renderSkillBlock(skill('edge-cases'))).toBe('### edge-cases\n\n_Use for edge-cases._\n\nBody of edge-cases.');
  });

  it('keeps link order and drops disabled skills', () => {
    const r = renderSkills([skill('b'), skill('off', false), skill('a')]);
    expect(r.names).toEqual(['b', 'a']);
    expect(r.ids).toEqual(['id-b', 'id-a']);
    expect(r.blocks.join('\n')).not.toContain('off');
  });

  it('feeds the Skills / rules section of the assembled prompt', () => {
    const { blocks } = renderSkills([skill('first'), skill('second')]);
    const { assembly } = assemblePrompt({ system: 'sys', diff: 'd', skills: blocks });
    expect(assembly.skills).toBe(blocks.join('\n\n'));
    expect(assembly.user.indexOf('### first')).toBeLessThan(assembly.user.indexOf('### second'));
    expect(assembly.user).toContain('## Skills / rules');
  });

  it('no enabled skill → no skills section', () => {
    const { blocks } = renderSkills([skill('off', false)]);
    expect(blocks).toEqual([]);
    expect(assemblePrompt({ system: 's', diff: 'd' }).assembly.skills).toBeNull();
  });
});
