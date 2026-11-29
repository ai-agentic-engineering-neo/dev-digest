/**
 * SkillsService — hermetic application-layer test (OA-T1): in-memory store +
 * MockUnitOfWork. No DB, no network. Repository SQL lives in skills.it.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { MockUnitOfWork } from '../src/adapters/mocks.js';
import { AppError, NotFoundError } from '../src/platform/errors.js';
import { SkillsService } from '../src/modules/skills/service.js';
import type { SkillsStore } from '../src/modules/skills/ports.js';
import type { NewSkill, SkillChanges, SkillRecord, SkillVersionRecord } from '../src/modules/skills/types.js';

class FakeSkillsStore implements SkillsStore {
  records = new Map<string, SkillRecord>();
  versions: SkillVersionRecord[] = [];
  private seq = 0;

  async list(workspaceId: string) {
    return [...this.records.values()].filter((r) => r.workspaceId === workspaceId);
  }
  async findById(workspaceId: string, id: string) {
    const r = this.records.get(id);
    return r && r.workspaceId === workspaceId ? r : undefined;
  }
  async insert(skill: NewSkill) {
    const rec: SkillRecord = { ...skill, id: `s${++this.seq}`, evidenceFiles: null, createdAt: new Date(0) };
    this.records.set(rec.id, rec);
    return rec;
  }
  async update(workspaceId: string, id: string, changes: SkillChanges) {
    const r = await this.findById(workspaceId, id);
    if (!r) return undefined;
    const next = { ...r, ...changes };
    this.records.set(id, next);
    return next;
  }
  async deleteById(workspaceId: string, id: string) {
    const r = await this.findById(workspaceId, id);
    return r ? this.records.delete(id) : false;
  }
  async snapshotVersion(skillId: string, version: number, body: string) {
    this.versions.push({ skillId, version, body, createdAt: new Date(0) });
  }
  async listVersions(skillId: string) {
    return this.versions.filter((v) => v.skillId === skillId).sort((a, b) => b.version - a.version);
  }
  async agentUses() {
    return [{ agentId: 'ag1', agentName: 'Test Quality Reviewer', agentEnabled: true, order: 0 }];
  }
  async runUsage() {
    return {
      total: 3,
      lastUsedAt: new Date('2026-11-29T10:00:00Z'),
      recent: [
        {
          runId: 'r1', ranAt: new Date('2026-11-29T10:00:00Z'), agentName: 'Test Quality Reviewer',
          prId: 'p1', prNumber: 7, repoId: 'repo1', status: 'done', findings: 2, skillsTokens: 420,
        },
      ],
    };
  }
}

function make() {
  const store = new FakeSkillsStore();
  const uow = new MockUnitOfWork();
  const service = new SkillsService({
    store,
    uow,
    log: { warn: () => {} },
    tokenizer: { count: (text: string) => text.length },
  });
  return { service, store, uow };
}

const INPUT = {
  name: 'edge-cases',
  description: 'Use when logic has limits.',
  type: 'rubric' as const,
  body: '# Edge cases',
  source: 'manual' as const,
};

const b64 = (u8: Uint8Array) => Buffer.from(u8).toString('base64');

describe('SkillsService', () => {
  it('create writes the skill and its v1 snapshot in one unit of work', async () => {
    const { service, store, uow } = make();
    const skill = await service.create('ws', INPUT);
    expect(skill).toMatchObject({ name: 'edge-cases', version: 1, enabled: true, source: 'manual' });
    expect(store.versions).toEqual([expect.objectContaining({ skillId: skill.id, version: 1, body: '# Edge cases' })]);
    expect(uow.runs).toBe(1);
  });

  it('imported skills start disabled unless enabled is explicit', async () => {
    const { service } = make();
    expect((await service.create('ws', { ...INPUT, source: 'imported_file' })).enabled).toBe(false);
    expect((await service.create('ws', { ...INPUT, source: 'imported_file', enabled: true })).enabled).toBe(true);
  });

  it('a body change bumps the version and snapshots it', async () => {
    const { service, store } = make();
    const skill = await service.create('ws', INPUT);
    const updated = await service.update('ws', skill.id, { body: '# Edge cases v2' });
    expect(updated.version).toBe(2);
    expect(store.versions.map((v) => v.version)).toEqual([1, 2]);
    const history = await service.listVersions('ws', skill.id);
    expect(history.map((v) => v.version)).toEqual([2, 1]);
  });

  it('toggling enabled (or an unchanged value) does not bump the version', async () => {
    const { service, store } = make();
    const skill = await service.create('ws', INPUT);
    expect((await service.update('ws', skill.id, { enabled: false })).version).toBe(1);
    expect((await service.update('ws', skill.id, { name: 'edge-cases' })).version).toBe(1);
    expect(store.versions).toHaveLength(1);
  });

  it('is workspace-scoped: another workspace gets NotFoundError', async () => {
    const { service } = make();
    const skill = await service.create('ws', INPUT);
    await expect(service.get('other', skill.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.update('other', skill.id, { body: 'x' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.delete('other', skill.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('previewImport parses a markdown upload and persists nothing', async () => {
    const { service, store } = make();
    const md = '---\nname: flaky\ndescription: Use on tests.\ntype: rubric\n---\n# Flaky\nBody';
    const preview = service.previewImport({ filename: 'flaky.md', content_base64: b64(strToU8(md)) });
    expect(preview).toMatchObject({ name: 'flaky', description: 'Use on tests.', type: 'rubric', source_kind: 'markdown' });
    expect(store.records.size).toBe(0);
  });

  it('previewImport maps a rejected upload to a 422 AppError', async () => {
    const { service } = make();
    const zip = zipSync({ 'readme.txt': strToU8('hi') });
    try {
      service.previewImport({ filename: 'x.zip', content_base64: b64(zip) });
      expect.fail('should throw');
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).statusCode).toBe(422);
      expect((err as AppError).code).toBe('skill_import_invalid');
    }
  });

  it('stats returns the exact prompt block, its token cost, agents and runs', async () => {
    const { service } = make();
    const skill = await service.create('ws', INPUT);
    const stats = await service.stats('ws', skill.id);
    expect(stats.prompt_block).toBe('### edge-cases\n\n_Use when logic has limits._\n\n# Edge cases');
    expect(stats.tokens).toBe(stats.prompt_block.length);
    expect(stats.agents).toEqual([{ agent_id: 'ag1', agent_name: 'Test Quality Reviewer', agent_enabled: true, order: 0 }]);
    expect(stats).toMatchObject({ runs_total: 3, last_used_at: '2026-11-29T10:00:00.000Z' });
    expect(stats.recent_runs[0]).toMatchObject({ run_id: 'r1', pr_number: 7, skills_tokens: 420 });
    await expect(service.stats('other', skill.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});
