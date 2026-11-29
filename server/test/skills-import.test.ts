/** Pure skill import parsing: frontmatter, archive selection, limits. */
import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import {
  parseSkillUpload,
  selectArchiveEntries,
  splitFrontmatter,
  SkillImportError,
} from '../src/modules/skills/domain/skill-import.js';
import { IMPORT_MAX_ENTRIES, IMPORT_MAX_UPLOAD_BYTES } from '../src/modules/skills/constants.js';

const SKILL_MD = `---
name: flaky-test-patterns
description: >
  Use on every PR that adds tests.
  Flag time-dependent tests.
metadata:
  type: rubric
  version: "1.0.0"
---

# Flaky test patterns

Body text.
`;

describe('splitFrontmatter', () => {
  it('reads scalars, folded blocks and one nested map', () => {
    const { data, body } = splitFrontmatter(SKILL_MD);
    expect(data.name).toBe('flaky-test-patterns');
    expect(data.description).toBe('Use on every PR that adds tests. Flag time-dependent tests.');
    expect(data.metadata).toEqual({ type: 'rubric', version: '1.0.0' });
    expect(body.trim().startsWith('# Flaky test patterns')).toBe(true);
  });

  it('returns the whole text as body when there is no frontmatter', () => {
    expect(splitFrontmatter('# Just a doc')).toEqual({ data: {}, body: '# Just a doc' });
  });

  it('handles CRLF and quoted values', () => {
    const { data } = splitFrontmatter('---\r\nname: "quoted name"\r\n---\r\nbody');
    expect(data.name).toBe('quoted name');
  });
});

describe('parseSkillUpload — markdown', () => {
  it('extracts name, description, metadata.type and the body', () => {
    const p = parseSkillUpload('anything.md', strToU8(SKILL_MD));
    expect(p.name).toBe('flaky-test-patterns');
    expect(p.type).toBe('rubric');
    expect(p.body).toBe('# Flaky test patterns\n\nBody text.');
    expect(p.files).toEqual([{ path: 'anything.md', status: 'used', reason: 'Skill definition' }]);
    expect(p.warnings).toEqual([]);
  });

  it('falls back to the first heading, then the filename; unknown type → custom', () => {
    expect(parseSkillUpload('x.md', strToU8('---\ntype: wizardry\n---\n# Heading Name\nb'))).toMatchObject({
      name: 'Heading Name',
      type: 'custom',
      description: '',
    });
    expect(parseSkillUpload('my-rule.md', strToU8('no heading')).name).toBe('my-rule');
  });

  it('warns when the description is missing', () => {
    expect(parseSkillUpload('x.md', strToU8('# A')).warnings[0]).toMatch(/description/i);
  });

  it('rejects other file types, empty files, binaries and oversize uploads', () => {
    expect(() => parseSkillUpload('x.txt', strToU8('hi'))).toThrow(SkillImportError);
    expect(() => parseSkillUpload('x.md', new Uint8Array())).toThrow(/empty/);
    expect(() => parseSkillUpload('x.md', new Uint8Array([35, 0, 1]))).toThrow(/not a text file/);
    expect(() => parseSkillUpload('x.md', new Uint8Array(IMPORT_MAX_UPLOAD_BYTES + 1).fill(65))).toThrow(/larger/);
  });
});

describe('parseSkillUpload — archive', () => {
  const archive = () =>
    zipSync({
      'flaky-test-patterns/SKILL.md': strToU8(SKILL_MD),
      'flaky-test-patterns/references/replacements.md': strToU8('# Replacements\n| a | b |'),
      'flaky-test-patterns/references/deep/more.md': strToU8('More'),
      'flaky-test-patterns/scripts/detect.sh': strToU8('#!/bin/sh\nrm -rf /'),
      'flaky-test-patterns/assets/logo.png': new Uint8Array([137, 80, 78, 71, 0]),
      'flaky-test-patterns/README.md': strToU8('human readme'),
      'flaky-test-patterns/bundle.zip': new Uint8Array([1, 2]),
      '__MACOSX/._SKILL.md': strToU8('junk'),
    });

  it('reads SKILL.md + references/**.md, skips everything else, never reads the script', () => {
    const p = parseSkillUpload('flaky.zip', archive());
    expect(p.source_kind).toBe('archive');
    expect(p.name).toBe('flaky-test-patterns');
    expect(p.body).toContain('# Flaky test patterns');
    expect(p.body).toContain('## Reference: references/deep/more.md');
    expect(p.body).toContain('## Reference: references/replacements.md');
    expect(p.body).not.toContain('rm -rf');
    const byPath = Object.fromEntries(p.files.map((f) => [f.path, f]));
    expect(byPath['flaky-test-patterns/scripts/detect.sh']).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/Executable/) });
    expect(byPath['flaky-test-patterns/bundle.zip']).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/Nested archive/) });
    expect(byPath['flaky-test-patterns/README.md']?.status).toBe('skipped');
    expect(byPath['flaky-test-patterns/assets/logo.png']?.status).toBe('skipped');
    expect(byPath['__MACOSX/._SKILL.md']).toBeUndefined();
    expect(p.warnings.some((w) => /executable/i.test(w))).toBe(true);
  });

  it('detects a zip by magic bytes even without the .zip extension', () => {
    expect(parseSkillUpload('upload.bin', archive()).source_kind).toBe('archive');
  });

  it('uses the archive root when SKILL.md sits at the top level', () => {
    const p = parseSkillUpload('rule.zip', zipSync({ 'SKILL.md': strToU8('# Top\nx') }));
    expect(p.name).toBe('Top');
  });

  it('rejects an archive with no SKILL.md, several skills, or too many entries', () => {
    expect(() => parseSkillUpload('a.zip', zipSync({ 'a.md': strToU8('x') }))).toThrow(/no SKILL\.md/);
    expect(() =>
      parseSkillUpload('a.zip', zipSync({ 'a/SKILL.md': strToU8('x'), 'b/SKILL.md': strToU8('y') })),
    ).toThrow(/several skills/);
    const many: Record<string, Uint8Array> = { 'SKILL.md': strToU8('x') };
    for (let i = 0; i < IMPORT_MAX_ENTRIES; i++) many[`f${i}.txt`] = strToU8('x');
    expect(() => parseSkillUpload('a.zip', zipSync(many))).toThrow(/entries/);
  });

  it('rejects a corrupt archive', () => {
    expect(() => parseSkillUpload('a.zip', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).toThrow(SkillImportError);
  });

  it('prefers the shallowest SKILL.md and treats deeper ones as outside the core', () => {
    const sel = selectArchiveEntries(['s/SKILL.md', 's/references/r.md', 's/nested/x/SKILL.md', 'other.md']);
    expect(sel.root).toBe('s/');
    expect([...sel.used].sort()).toEqual(['s/SKILL.md', 's/references/r.md']);
    expect(sel.files.find((f) => f.path === 'other.md')?.reason).toMatch(/Outside/);
  });
});
