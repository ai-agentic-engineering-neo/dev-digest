import { describe, it, expect } from 'vitest';
import { usedByPath } from '../src/modules/project-context/domain.js';

const A = { id: 'a1', name: 'Alpha' };
const B = { id: 'b1', name: 'Beta' };

function run(over: Partial<Parameters<typeof usedByPath>[0]> = {}) {
  return usedByPath({
    direct: [],
    links: [],
    enabledSkillIds: new Set<string>(),
    skillDocs: new Map<string, readonly string[]>(),
    ...over,
  });
}

describe('usedByPath', () => {
  it('maps a direct attachment to the agent (id and name)', () => {
    const map = run({ direct: [{ agent: A, path: 'docs/a.md' }] });
    expect(map.get('docs/a.md')).toEqual([A]);
  });

  it('gives an agent a path inherited through an enabled skill', () => {
    const map = run({
      links: [{ agent: B, skillId: 's1' }],
      enabledSkillIds: new Set(['s1']),
      skillDocs: new Map([['s1', ['docs/a.md']]]),
    });
    expect(map.get('docs/a.md')).toEqual([B]);
  });

  it('counts an agent once for a direct attachment plus two skills with the same path', () => {
    const map = run({
      direct: [{ agent: A, path: 'docs/a.md' }],
      links: [
        { agent: A, skillId: 's1' },
        { agent: A, skillId: 's2' },
      ],
      enabledSkillIds: new Set(['s1', 's2']),
      skillDocs: new Map([
        ['s1', ['docs/a.md']],
        ['s2', ['docs/a.md']],
      ]),
    });
    expect(map.get('docs/a.md')).toEqual([A]);
  });

  it('ignores a skill that is not enabled even through a link', () => {
    const map = run({
      links: [{ agent: A, skillId: 's1' }],
      enabledSkillIds: new Set<string>(),
      skillDocs: new Map([['s1', ['docs/a.md']]]),
    });
    expect(map.get('docs/a.md')).toBeUndefined();
  });

  it('has no entry for a path nobody uses', () => {
    expect(run({ direct: [{ agent: A, path: 'docs/a.md' }] }).get('docs/b.md')).toBeUndefined();
  });

  it('sorts by name ignoring case, then by id', () => {
    const agents = [
      { id: 'x', name: 'bob' },
      { id: 'y', name: 'Alice' },
      { id: 'z', name: 'alice' },
      { id: 'a', name: 'alice' },
    ];
    const map = run({ direct: agents.map((agent) => ({ agent, path: 'p.md' })) });
    // alice(a), Alice(y), alice(z) share a lower-cased name, so id decides; then bob.
    expect(map.get('p.md')!.map((a) => a.id)).toEqual(['a', 'y', 'z', 'x']);
  });
});
