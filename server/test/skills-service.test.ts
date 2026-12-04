import { describe, it, expect, beforeEach } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import type { Skill, SkillVersion, SkillVersionSummary } from '@devdigest/shared';
import { SkillsService } from '../src/modules/skills/service.js';
import type {
  AgentSkillBlock,
  NewSkill,
  SkillPatch,
  SkillStore,
} from '../src/modules/skills/ports.js';
import { FflateArchiveReader } from '../src/adapters/archive/index.js';
import { ConflictError, NotFoundError } from '../src/platform/errors.js';

const WS = 'ws-1';

/** In-memory SkillStore: same contract as the Drizzle repository. */
class FakeStore implements SkillStore {
  skills = new Map<string, Skill & { workspaceId: string }>();
  versions: SkillVersion[] = [];
  private seq = 0;

  async list(ws: string) {
    return [...this.skills.values()].filter((s) => s.workspaceId === ws);
  }
  async getById(ws: string, id: string) {
    const s = this.skills.get(id);
    return s && s.workspaceId === ws ? s : undefined;
  }
  async findByName(ws: string, name: string) {
    return [...this.skills.values()].find((s) => s.workspaceId === ws && s.name === name);
  }
  async insert(v: NewSkill) {
    const id = `skill-${++this.seq}`;
    const skill = {
      id,
      workspaceId: v.workspaceId,
      name: v.name,
      description: v.description,
      type: v.type,
      source: v.source,
      body: v.body,
      enabled: v.enabled,
      version: 1,
      agent_count: 0,
    };
    this.skills.set(id, skill);
    this.versions.push({ skill_id: id, version: 1, body: v.body, created_at: 'now' });
    return skill;
  }
  async update(ws: string, id: string, patch: SkillPatch) {
    const s = await this.getById(ws, id);
    if (!s) return undefined;
    const next = { ...s, ...patch };
    this.skills.set(id, next);
    if (patch.version !== undefined) {
      this.versions.push({ skill_id: id, version: patch.version, body: next.body, created_at: 'now' });
    }
    return next;
  }
  async delete(ws: string, id: string) {
    return (await this.getById(ws, id)) ? this.skills.delete(id) : false;
  }
  async listVersions(skillId: string): Promise<SkillVersionSummary[]> {
    return this.versions
      .filter((v) => v.skill_id === skillId)
      .sort((a, b) => b.version - a.version)
      .map(({ body: _b, ...rest }) => rest);
  }
  async getVersion(skillId: string, version: number) {
    return this.versions.find((v) => v.skill_id === skillId && v.version === version);
  }
  async enabledBlocksForAgent(): Promise<AgentSkillBlock[]> {
    return [];
  }
}

const b64 = (bytes: Uint8Array | string) =>
  Buffer.from(typeof bytes === 'string' ? strToU8(bytes) : bytes).toString('base64');

const INPUT = { name: 'edge-cases', description: 'Flag missing edge cases.', type: 'rubric' as const, body: 'v1 body' };

describe('SkillsService', () => {
  let store: FakeStore;
  let service: SkillsService;
  beforeEach(() => {
    store = new FakeStore();
    service = new SkillsService({ store, archive: new FflateArchiveReader() });
  });

  describe('CRUD', () => {
    it('creates a manual skill enabled by default, with version 1', async () => {
      const s = await service.create(WS, INPUT);
      expect(s).toMatchObject({ source: 'manual', enabled: true, version: 1 });
      expect(await service.listVersions(WS, s.id)).toHaveLength(1);
    });

    it('forces imported skills to disabled even when enabled=true is sent', async () => {
      const s = await service.create(WS, { ...INPUT, source: 'imported_file', enabled: true });
      expect(s.enabled).toBe(false);
    });

    it('rejects a duplicate name in the same workspace with a 409', async () => {
      await service.create(WS, INPUT);
      await expect(service.create(WS, INPUT)).rejects.toBeInstanceOf(ConflictError);
      await expect(service.create('other-ws', INPUT)).resolves.toMatchObject({ name: 'edge-cases' });
    });

    it('rejects renaming onto an existing name, but allows keeping its own name', async () => {
      await service.create(WS, INPUT);
      const other = await service.create(WS, { ...INPUT, name: 'flaky-tests' });
      await expect(service.update(WS, other.id, { name: 'edge-cases' })).rejects.toMatchObject({
        statusCode: 409,
        code: 'conflict',
      });
      await expect(service.update(WS, other.id, { name: 'flaky-tests' })).resolves.toBeDefined();
    });

    it('bumps the version and snapshots only when the body changes', async () => {
      const s = await service.create(WS, INPUT);
      const meta = await service.update(WS, s.id, { description: 'Flag more.', type: 'convention', enabled: false });
      expect(meta.version).toBe(1);
      const same = await service.update(WS, s.id, { body: 'v1 body' });
      expect(same.version).toBe(1);
      const v2 = await service.update(WS, s.id, { body: 'v2 body' });
      expect(v2.version).toBe(2);
      expect((await service.listVersions(WS, s.id)).map((v) => v.version)).toEqual([2, 1]);
      expect((await service.getVersion(WS, s.id, 1)).body).toBe('v1 body');
    });

    it('404s for unknown skills and versions, and for other workspaces', async () => {
      const s = await service.create(WS, INPUT);
      await expect(service.get('other-ws', s.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(service.getVersion(WS, s.id, 9)).rejects.toBeInstanceOf(NotFoundError);
      await expect(service.delete(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
      await service.delete(WS, s.id);
      await expect(service.get(WS, s.id)).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('previewImport', () => {
    it('parses a .md upload', () => {
      const md = '---\nname: flaky-tests\ndescription: Flag flaky tests.\ntype: custom\n---\n# Flaky\n\nBody';
      const p = service.previewImport({ filename: 'flaky-tests.md', content_base64: b64(md) });
      expect(p).toMatchObject({
        name: 'flaky-tests',
        type: 'custom',
        source_file: 'flaky-tests.md',
        ignored_files: [],
      });
      expect(store.skills.size).toBe(0); // persists nothing
    });

    it('picks SKILL.md from a zip and lists everything else as ignored', () => {
      const zip = zipSync({
        'pkg/SKILL.md': strToU8('---\nname: pkg-skill\ntype: rubric\n---\nRules'),
        'pkg/README.md': strToU8('readme'),
        'pkg/run.sh': strToU8('echo hi'),
        'pkg/helper.py': strToU8('print(1)'),
      });
      const p = service.previewImport({ filename: 'pkg.ZIP', content_base64: b64(zip) });
      expect(p.name).toBe('pkg-skill');
      expect(p.body).toBe('Rules');
      expect(p.source_file).toBe('pkg/SKILL.md');
      expect(p.ignored_files).toEqual(['pkg/README.md', 'pkg/helper.py', 'pkg/run.sh']);
    });

    it('uses the only .md of a zip without SKILL.md', () => {
      const zip = zipSync({ 'rules.md': strToU8('# Rules\n\nFlag x.'), 'a.txt': strToU8('a') });
      const p = service.previewImport({ filename: 'x.zip', content_base64: b64(zip) });
      expect(p).toMatchObject({ name: 'rules', source_file: 'rules.md', ignored_files: ['a.txt'] });
    });

    it('400s on a zip with several .md files and no SKILL.md', () => {
      const zip = zipSync({ 'a.md': strToU8('a'), 'b.md': strToU8('b') });
      expect(() => service.previewImport({ filename: 'x.zip', content_base64: b64(zip) })).toThrow(
        expect.objectContaining({ statusCode: 400, code: 'skill_import_invalid' }),
      );
    });

    it('400s on an unsupported extension, an empty file, an oversized file and a corrupt zip', () => {
      const call = (filename: string, content: string) => () =>
        service.previewImport({ filename, content_base64: content });
      expect(call('run.sh', b64('echo'))).toThrow(/Unsupported file type/);
      expect(call('a.md', '====')).toThrow(/empty/);
      expect(call('a.md', b64(new Uint8Array(1_048_577)))).toThrow(/larger than 1 MB/);
      expect(call('a.zip', b64('not a zip'))).toThrow(
        expect.objectContaining({ statusCode: 400, message: expect.stringMatching(/Not a readable zip/) }),
      );
    });
  });
});
