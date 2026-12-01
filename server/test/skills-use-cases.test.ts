import { describe, it, expect } from 'vitest';
import { AssertSkillsOwned } from '../src/modules/skills/application/assert-owned.js';
import { CreateSkill, RestoreSkillVersion, UpdateSkill } from '../src/modules/skills/application/commands.js';
import type {
  PullCount,
  SkillRepository,
  SkillStatsReadModel,
  SkillsUnitOfWork,
} from '../src/modules/skills/application/ports.js';
import { GetSkillStats, ListSkills } from '../src/modules/skills/application/queries.js';
import type { Skill, SkillVersion } from '../src/modules/skills/domain/skill.js';
import type { FindingTally } from '../src/modules/skills/domain/stats.js';

/** Application ring: in-memory fakes of the ports, no Postgres, no buildApp. */
const NOW = new Date('2026-03-31T00:00:00.000Z');
const clock = { now: () => NOW };

function memorySkills() {
  const rows: (Skill & { workspaceId: string })[] = [];
  const versions: (SkillVersion & { skillId: string })[] = [];
  const calls: string[] = [];
  const strip = ({ workspaceId: _ws, ...skill }: Skill & { workspaceId: string }): Skill => skill;
  const find = (ws: string, id: string) => rows.find((r) => r.workspaceId === ws && r.id === id);

  const skills: SkillRepository = {
    lockForWrite: async (ws) => void calls.push(`lock:${ws}`),
    list: async (ws) => rows.filter((r) => r.workspaceId === ws).map(strip),
    findById: async (ws, id) => {
      const row = find(ws, id);
      return row ? strip(row) : null;
    },
    findByName: async (ws, name) => {
      calls.push(`findByName:${name}`);
      const row = rows.find((r) => r.workspaceId === ws && r.name === name);
      return row ? strip(row) : null;
    },
    existingIds: async (ws, ids) =>
      ids.map((id) => id.toLowerCase()).filter((id) => find(ws, id) !== undefined),
    insert: async (workspaceId, skill) => {
      const row = { ...skill, id: `s${rows.length + 1}`, evidenceFiles: null, workspaceId };
      rows.push(row);
      return strip(row);
    },
    update: async (ws, id, changes) => {
      calls.push(`update:${id}`);
      const row = find(ws, id);
      if (!row) return null;
      Object.assign(row, changes);
      return strip(row);
    },
    delete: async () => false,
    addVersion: async (_ws, skillId, version) =>
      void versions.push({ ...version, skillId, createdAt: NOW }),
    listVersions: async (_ws, skillId) => versions.filter((v) => v.skillId === skillId).reverse(),
    findVersion: async (ws, skillId, version) =>
      (find(ws, skillId) && versions.find((v) => v.skillId === skillId && v.version === version)) ??
      null,
  };
  let transactions = 0;
  const uow: SkillsUnitOfWork = {
    run: (work) => {
      transactions += 1;
      return work({ skills });
    },
  };
  const create = new CreateSkill({ uow });
  const add = (workspaceId: string, name: string) =>
    create.execute({ workspaceId, name, description: '', type: 'custom', body: `body of ${name}` });
  return { skills, uow, create, add, versions, calls, transactions: () => transactions };
}

describe('CreateSkill', () => {
  it('locks, checks the name and saves v1 with its snapshot in one transaction', async () => {
    const m = memorySkills();
    const skill = await m.add('ws1', 'a');
    expect(skill).toMatchObject({ version: 1, enabled: true, source: 'manual' });
    expect(m.versions).toEqual([
      { skillId: skill.id, version: 1, body: 'body of a', note: 'Initial version', createdAt: NOW },
    ]);
    expect(m.calls).toEqual(['lock:ws1', 'findByName:a']);
    expect(m.transactions()).toBe(1);
  });

  it('rejects a taken name, but allows it in another workspace', async () => {
    const m = memorySkills();
    await m.add('ws1', 'a');
    await expect(m.add('ws1', 'a')).rejects.toMatchObject({ code: 'skill_name_taken' });
    await expect(m.add('ws2', 'a')).resolves.toMatchObject({ name: 'a' });
    expect(m.versions).toHaveLength(2);
  });
});

describe('UpdateSkill', () => {
  it('snapshots a changed body', async () => {
    const m = memorySkills();
    const skill = await m.add('ws1', 'a');
    const updated = await new UpdateSkill({ uow: m.uow }).execute({
      workspaceId: 'ws1',
      skillId: skill.id,
      changes: { body: 'new' },
      note: 'why',
    });
    expect(updated).toMatchObject({ body: 'new', version: 2 });
    expect(m.versions.at(-1)).toMatchObject({ version: 2, body: 'new', note: 'why' });
  });

  it('writes nothing when there is no change', async () => {
    const m = memorySkills();
    const skill = await m.add('ws1', 'a');
    const result = await new UpdateSkill({ uow: m.uow }).execute({
      workspaceId: 'ws1',
      skillId: skill.id,
      changes: {},
    });
    expect(result).toEqual(skill);
    expect(m.calls).not.toContain(`update:${skill.id}`);
    expect(m.versions).toHaveLength(1);
  });

  it('checks the name only when it changes', async () => {
    const m = memorySkills();
    await m.add('ws1', 'taken');
    const skill = await m.add('ws1', 'a');
    const update = new UpdateSkill({ uow: m.uow });
    await expect(
      update.execute({ workspaceId: 'ws1', skillId: skill.id, changes: { name: 'taken' } }),
    ).rejects.toMatchObject({ code: 'skill_name_taken' });
    expect(m.calls).not.toContain(`update:${skill.id}`);

    m.calls.length = 0;
    await update.execute({
      workspaceId: 'ws1',
      skillId: skill.id,
      changes: { name: 'a', enabled: false },
    });
    expect(m.calls).toEqual(['lock:ws1', `update:${skill.id}`]);
    expect(m.versions).toHaveLength(2);
  });

  it('does not touch a skill of another workspace', async () => {
    const m = memorySkills();
    const skill = await m.add('ws1', 'a');
    await expect(
      new UpdateSkill({ uow: m.uow }).execute({
        workspaceId: 'ws2',
        skillId: skill.id,
        changes: { body: 'x' },
      }),
    ).rejects.toMatchObject({ code: 'skill_not_found' });
  });
});

describe('RestoreSkillVersion', () => {
  it('appends a new version with the old body', async () => {
    const m = memorySkills();
    const skill = await m.add('ws1', 'a');
    await new UpdateSkill({ uow: m.uow }).execute({
      workspaceId: 'ws1',
      skillId: skill.id,
      changes: { body: 'new' },
    });
    const restored = await new RestoreSkillVersion({ uow: m.uow }).execute({
      workspaceId: 'ws1',
      skillId: skill.id,
      version: 1,
    });
    expect(restored).toMatchObject({ body: 'body of a', version: 3 });
    expect(m.versions.at(-1)).toMatchObject({ version: 3, note: 'Restored from v1' });
  });

  it('rejects an unknown version or skill', async () => {
    const m = memorySkills();
    const skill = await m.add('ws1', 'a');
    const restore = new RestoreSkillVersion({ uow: m.uow });
    await expect(
      restore.execute({ workspaceId: 'ws1', skillId: skill.id, version: 9 }),
    ).rejects.toMatchObject({ code: 'skill_not_found', message: 'Skill version not found' });
    await expect(
      restore.execute({ workspaceId: 'ws2', skillId: skill.id, version: 1 }),
    ).rejects.toMatchObject({ code: 'skill_not_found' });
    expect(m.versions).toHaveLength(1);
  });
});

describe('AssertSkillsOwned', () => {
  it('accepts own ids in any case and lists the foreign ones', async () => {
    const m = memorySkills();
    const own = await m.add('ws1', 'a');
    const foreign = await m.add('ws2', 'b');
    const assertOwned = new AssertSkillsOwned({ skills: m.skills });
    await expect(
      assertOwned.execute({ workspaceId: 'ws1', skillIds: [own.id.toUpperCase()] }),
    ).resolves.toBeUndefined();
    await expect(assertOwned.execute({ workspaceId: 'ws1', skillIds: [] })).resolves.toBeUndefined();
    await expect(
      assertOwned.execute({ workspaceId: 'ws1', skillIds: [own.id, foreign.id] }),
    ).rejects.toMatchObject({ code: 'skill_not_found', details: { skill_ids: [foreign.id] } });
  });
});

function memoryStats(data: { pulls: PullCount[]; tallies: FindingTally[] }) {
  const since: Date[] = [];
  const only = <T extends { skillId: string }>(items: T[], skillId?: string) =>
    items.filter((i) => skillId === undefined || i.skillId === skillId);
  const stats: SkillStatsReadModel = {
    usedBy: async () => [{ id: 'agent1', name: 'A' }],
    usedByCounts: async () => [{ skillId: 's1', agents: 2 }],
    pullCounts: async (_ws, from, skillId) => {
      since.push(from);
      return only(data.pulls, skillId);
    },
    findingTallies: async (_ws, from, skillId) => {
      since.push(from);
      return only(data.tallies, skillId);
    },
  };
  return { stats, since };
}

const STATS = {
  pulls: [{ skillId: 's1', runs: 4, pulled: 1 }],
  tallies: [
    { skillId: 's1', category: 'bug', total: 3, accepted: 1, dismissed: 1 },
    { skillId: 's1', category: 'security', total: 1, accepted: 1, dismissed: 0 },
  ],
};
const WINDOW_START = new Date('2026-03-01T00:00:00.000Z');

describe('ListSkills', () => {
  it('joins each skill with its usage over the last 30 days; null without data', async () => {
    const m = memorySkills();
    await m.add('ws1', 'used');
    await m.add('ws1', 'unused');
    const { stats, since } = memoryStats(STATS);
    const items = await new ListSkills({ skills: m.skills, stats, clock }).execute({
      workspaceId: 'ws1',
    });
    expect(
      items.map(({ skill, ...rest }) => ({ name: skill.name, ...rest })),
    ).toEqual([
      { name: 'used', usedByCount: 2, pullRate: 0.25, acceptRate: 2 / 3 },
      { name: 'unused', usedByCount: 0, pullRate: null, acceptRate: null },
    ]);
    expect(since).toEqual([WINDOW_START, WINDOW_START]);
  });
});

describe('GetSkillStats', () => {
  it('summarizes one skill', async () => {
    const m = memorySkills();
    const skill = await m.add('ws1', 'used');
    const { stats, since } = memoryStats(STATS);
    await expect(
      new GetSkillStats({ skills: m.skills, stats, clock }).execute({
        workspaceId: 'ws1',
        skillId: skill.id,
      }),
    ).resolves.toEqual({
      usedBy: [{ id: 'agent1', name: 'A' }],
      pullRate: 0.25,
      acceptRate: 2 / 3,
      findings: 4,
      findingsByCategory: [
        { category: 'bug', count: 3 },
        { category: 'security', count: 1 },
      ],
    });
    expect(since).toEqual([WINDOW_START, WINDOW_START]);
  });

  it('reads no stats for a skill of another workspace', async () => {
    const m = memorySkills();
    const skill = await m.add('ws1', 'a');
    const { stats, since } = memoryStats(STATS);
    await expect(
      new GetSkillStats({ skills: m.skills, stats, clock }).execute({
        workspaceId: 'ws2',
        skillId: skill.id,
      }),
    ).rejects.toMatchObject({ code: 'skill_not_found' });
    expect(since).toEqual([]);
  });
});
