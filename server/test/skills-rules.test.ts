import { describe, it, expect } from 'vitest';
import { restoreRevision, reviseSkill, type Skill } from '../src/modules/skills/domain/skill.js';
import { summarizeFindings } from '../src/modules/skills/domain/stats.js';
import { PrepareSkillLinks } from '../src/modules/agents/application/skill-links.js';

const skill: Skill = {
  id: 's1',
  name: 'a',
  description: '',
  type: 'custom',
  source: 'manual',
  body: 'old',
  enabled: true,
  version: 3,
  evidenceFiles: null,
};

describe('skill versions', () => {
  it('only a changed body bumps the version', () => {
    expect(reviseSkill(skill, { name: 'b', body: 'old' }, 'x').snapshot).toBeNull();
    expect(reviseSkill(skill, { enabled: false }).changes).toEqual({ enabled: false });
    expect(reviseSkill(skill, { body: 'new' }, '  ').snapshot).toEqual({
      version: 4,
      body: 'new',
      note: 'Edited',
    });
    expect(reviseSkill(skill, { body: 'new' }, 'why').changes.version).toBe(4);
  });

  it('restore appends a version, even with the current body', () => {
    const from = { version: 1, body: 'old', note: null, createdAt: new Date() };
    expect(restoreRevision(skill, from).snapshot).toEqual({
      version: 4,
      body: 'old',
      note: 'Restored from v1',
    });
  });
});

describe('finding summary', () => {
  it('sums categories and computes the accept rate over decided findings', () => {
    const base = { skillId: 's1' };
    expect(
      summarizeFindings([
        { ...base, category: 'bug', total: 1, accepted: 0, dismissed: 1 },
        { ...base, category: 'test', total: 4, accepted: 3, dismissed: 0 },
      ]),
    ).toEqual({
      total: 5,
      acceptRate: 0.75,
      byCategory: [
        { category: 'test', count: 4 },
        { category: 'bug', count: 1 },
      ],
    });
    expect(summarizeFindings([]).acceptRate).toBeNull();
  });
});

describe('PrepareSkillLinks', () => {
  it('dedupes (keeping order) before the ownership check', async () => {
    const seen: string[][] = [];
    const prepare = new PrepareSkillLinks({
      ownership: { assertOwned: async (_ws, ids) => void seen.push(ids) },
    });
    expect(await prepare.execute('ws', ['B', 'a', 'b', 'a'])).toEqual(['b', 'a']);
    expect(seen).toEqual([['b', 'a']]);
  });
});
