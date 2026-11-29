import { describe, expect, it } from 'vitest';
import type { Skill, SkillVersion } from '@devdigest/shared';
import { SkillsService } from '../src/modules/skills/service.js';
import type { ArchiveReader, NewSkill, SkillPatch, SkillRepository } from '../src/modules/skills/ports.js';
import { ZipArchiveReader } from '../src/adapters/archive/index.js';
import { MockArchiveReader } from '../src/adapters/mocks.js';
import { NotFoundError, ValidationError } from '../src/platform/errors.js';
import { buildZip } from './helpers/zip.js';

/** In-memory fake that implements the port. */
class InMemorySkillRepository implements SkillRepository {
  rows: Array<Skill & { workspaceId: string }> = [];
  versions: SkillVersion[] = [];
  private strip = ({ workspaceId: _ws, ...s }: Skill & { workspaceId: string }): Skill => s;

  async list(ws: string) {
    return this.rows.filter((r) => r.workspaceId === ws).map(this.strip);
  }
  async getById(ws: string, id: string) {
    const r = this.rows.find((x) => x.workspaceId === ws && x.id === id);
    return r ? this.strip(r) : null;
  }
  async findByName(ws: string, name: string) {
    const r = this.rows.find((x) => x.workspaceId === ws && x.name.toLowerCase() === name.toLowerCase());
    return r ? this.strip(r) : null;
  }
  async insert(v: NewSkill, version: number) {
    const row = {
      id: `s${this.rows.length + 1}`,
      workspaceId: v.workspaceId,
      name: v.name,
      description: v.description,
      type: v.type,
      source: v.source,
      body: v.body,
      enabled: v.enabled,
      version,
      evidence_files: null,
      agent_count: 0,
    };
    this.rows.push(row);
    this.versions.push({ skill_id: row.id, version, body: v.body, created_at: 'now' });
    return this.strip(row);
  }
  async update(ws: string, id: string, patch: SkillPatch) {
    const r = this.rows.find((x) => x.workspaceId === ws && x.id === id);
    if (!r) return null;
    const { version, ...fields } = patch;
    Object.assign(r, fields, version !== undefined ? { version } : {});
    if (version !== undefined) this.versions.push({ skill_id: id, version, body: r.body, created_at: 'now' });
    return this.strip(r);
  }
  async delete(ws: string, id: string) {
    const before = this.rows.length;
    this.rows = this.rows.filter((x) => !(x.workspaceId === ws && x.id === id));
    return this.rows.length < before;
  }
  async listVersions(skillId: string) {
    return this.versions.filter((v) => v.skill_id === skillId).sort((a, b) => b.version - a.version);
  }
  transaction<T>(fn: (repo: SkillRepository) => Promise<T>) {
    return fn(this);
  }
}

const make = (archive: ArchiveReader = new MockArchiveReader()) => {
  const skills = new InMemorySkillRepository();
  return { skills, archive, service: new SkillsService({ skills, archive }) };
};

const input = { name: 'Rule', description: 'When X, flag Y.', type: 'rubric' as const, body: 'Body v1' };
const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64');

describe('SkillsService CRUD', () => {
  it('creates a manual skill enabled at v1, imported ones disabled unless set', async () => {
    const { service } = make();
    const manual = await service.create('ws', input);
    expect(manual).toMatchObject({ enabled: true, version: 1, source: 'manual' });
    const imported = await service.create('ws', { ...input, name: 'Imp', source: 'imported_file' });
    expect(imported.enabled).toBe(false);
    const importedOn = await service.create('ws', { ...input, name: 'Imp2', source: 'imported_file', enabled: true });
    expect(importedOn.enabled).toBe(true);
  });

  it('rejects a duplicate name case-insensitively, per workspace', async () => {
    const { service } = make();
    await service.create('ws', input);
    await expect(service.create('ws', { ...input, name: 'RULE' })).rejects.toThrow(ValidationError);
    await expect(service.create('other', { ...input, name: 'rule' })).resolves.toBeTruthy();
  });

  it('a body change creates a new version; metadata and enabled do not', async () => {
    const { service } = make();
    const s = await service.create('ws', input);
    expect((await service.update('ws', s.id, { description: 'When Z.', enabled: false })).version).toBe(1);
    expect((await service.update('ws', s.id, { body: '  Body v1\n' })).version).toBe(1);
    const v2 = await service.update('ws', s.id, { body: 'Body v2' });
    expect(v2).toMatchObject({ version: 2, body: 'Body v2', enabled: false });
    expect((await service.versions('ws', s.id)).map((v) => [v.version, v.body])).toEqual([
      [2, 'Body v2'],
      [1, 'Body v1'],
    ]);
  });

  it('renaming to another skill’s name fails, renaming its own case is fine', async () => {
    const { service } = make();
    const a = await service.create('ws', input);
    await service.create('ws', { ...input, name: 'Other' });
    await expect(service.update('ws', a.id, { name: 'other' })).rejects.toThrow(ValidationError);
    expect((await service.update('ws', a.id, { name: 'RULE' })).name).toBe('RULE');
  });

  it('404s on unknown or foreign skills', async () => {
    const { service } = make();
    const s = await service.create('ws', input);
    await expect(service.get('other', s.id)).rejects.toThrow(NotFoundError);
    await expect(service.update('other', s.id, { body: 'x' })).rejects.toThrow(NotFoundError);
    await expect(service.delete('other', s.id)).rejects.toThrow(NotFoundError);
    await expect(service.versions('other', s.id)).rejects.toThrow(NotFoundError);
    await expect(service.delete('ws', s.id)).resolves.toEqual({ ok: true });
  });
});

describe('SkillsService.importPreview', () => {
  it('parses a markdown upload and saves nothing', async () => {
    const { service, skills } = make();
    const preview = service.importPreview({
      filename: 'mocking.md',
      content_base64: b64('---\nname: mocking-discipline\ndescription: Flag mocks.\ntype: convention\n---\nRules'),
    });
    expect(preview.draft).toEqual({ name: 'mocking-discipline', description: 'Flag mocks.', type: 'convention', body: 'Rules' });
    expect(preview.files).toEqual([{ path: 'mocking.md', size: expect.any(Number), status: 'core', reason: null }]);
    expect(skills.rows).toHaveLength(0);
  });

  it('reads only SKILL.md and references from a real archive; scripts are listed as skipped', () => {
    const { service, skills } = make(new ZipArchiveReader());
    const zip = buildZip([
      { path: 'flaky/SKILL.md', content: '---\nname: flaky\ndescription: Flag flaky tests.\nallowed-tools: Bash\n---\nBody' },
      { path: 'flaky/references/examples.md', content: '# Examples' },
      { path: 'flaky/scripts/check.sh', content: '#!/bin/sh\nexit 1' },
    ]);
    const preview = service.importPreview({ filename: 'flaky.skill', content_base64: b64(zip) });
    expect(preview.draft.name).toBe('flaky');
    expect(preview.files.map((f) => [f.path, f.status, f.reason])).toEqual([
      ['flaky/SKILL.md', 'core', null],
      ['flaky/references/examples.md', 'reference', null],
      ['flaky/scripts/check.sh', 'skipped', 'executable'],
    ]);
    expect(preview.warnings.join(' ')).toMatch(/allowed-tools/);
    expect(preview.warnings.join(' ')).toMatch(/executable/);
    expect(skills.rows).toHaveLength(0);
  });

  it('never decompresses skipped entries', () => {
    const archive = new MockArchiveReader(
      [
        { path: 'SKILL.md', size: 4, directory: false, symlink: false, encrypted: false },
        { path: 'run.sh', size: 4, directory: false, symlink: false, encrypted: false },
      ],
      { 'SKILL.md': '# A\n\nDo B.', 'run.sh': 'boom' },
    );
    make(archive).service.importPreview({ filename: 'a.zip', content_base64: b64('PK') });
    expect(archive.reads).toEqual(['SKILL.md']);
  });

  it('rejects bad input: type, base64, size, missing SKILL.md', () => {
    const { service } = make();
    expect(() => service.importPreview({ filename: 'a.exe', content_base64: b64('x') })).toThrow(ValidationError);
    expect(() => service.importPreview({ filename: 'a.md', content_base64: '###' })).toThrow(/base64/);
    expect(() =>
      service.importPreview({ filename: 'a.md', content_base64: b64('x'.repeat(70_000)) }),
    ).toThrow(/too large/);
    expect(() =>
      service.importPreview({ filename: 'a.zip', content_base64: b64(Buffer.alloc(1_000_001)) }),
    ).toThrow(/too large/);
    expect(() => service.importPreview({ filename: 'a.zip', content_base64: b64('PK') })).toThrow(/No SKILL.md/);
  });
});
