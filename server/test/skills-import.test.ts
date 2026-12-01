import { describe, it, expect } from 'vitest';
import { strToU8, zipSync, type Zippable } from 'fflate';
import { PreviewSkillImport } from '../src/modules/skills/application/import.js';
import { ZipArchiveReader } from '../src/modules/skills/infrastructure/zip-archive.reader.js';

const preview = new PreviewSkillImport({ archives: new ZipArchiveReader() });

const run = (filename: string, data: Uint8Array) => preview.execute({ filename, data });
const md = (filename: string, text: string) => run(filename, strToU8(text));
const zip = (files: Record<string, string | Uint8Array>, filename = 'pack.zip') => {
  const entries: Zippable = {};
  for (const [path, content] of Object.entries(files)) {
    entries[path] = typeof content === 'string' ? strToU8(content) : content;
  }
  return run(filename, zipSync(entries));
};
const code = (c: string) => expect.objectContaining({ code: c });

const SKILL = `---
name: flaky-test-patterns
description: "Flag X when Y: sleeps in tests"
type: rubric
---

# Flaky tests

Flag real timers.
`;

/** Overwrite the declared uncompressed size in every central directory record. */
function lieAboutSize(archive: Uint8Array, size: number): Uint8Array {
  const out = archive.slice();
  const view = new DataView(out.buffer);
  for (let at = 0; at + 46 <= out.length; at++) {
    if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, size, true);
  }
  return out;
}

describe('skill import: markdown', () => {
  it('reads the frontmatter and the body', () => {
    expect(md('whatever.md', SKILL)).toEqual({
      name: 'flaky-test-patterns',
      description: 'Flag X when Y: sleeps in tests',
      type: 'rubric',
      body: '# Flaky tests\n\nFlag real timers.',
      ignoredFiles: [],
      warnings: [],
    });
  });

  it('derives the name from the file name and falls back to "custom" with a warning', () => {
    const draft = md('over-mocking.md', 'Just a body.');
    expect(draft).toMatchObject({ name: 'over-mocking', description: '', type: 'custom' });
    expect(draft.warnings).toHaveLength(1);
    expect(md('a.md', '---\ntype: magic\n---\nbody').warnings[0]).toContain('magic');
  });

  it('handles CRLF, a BOM and block-scalar descriptions', () => {
    const draft = md(
      'a.md',
      '﻿---\r\nname: a\r\ndescription: >\r\n  first line\r\n  second line\r\ntype: security\r\n---\r\nbody\r\n',
    );
    expect(draft).toMatchObject({
      description: 'first line second line',
      type: 'security',
      body: 'body',
    });
  });

  it('cuts an over-long name and description, with warnings', () => {
    const draft = md(
      'a.md',
      `---\nname: ${'n'.repeat(100)}\ndescription: ${'d'.repeat(600)}\ntype: custom\n---\nbody`,
    );
    expect(draft.name).toHaveLength(80);
    expect(draft.description).toHaveLength(500);
    expect(draft.warnings).toHaveLength(2);
  });

  it('rejects an empty body, binary data, other extensions and oversized input', () => {
    expect(() => md('a.md', '---\nname: a\n---\n  \n')).toThrow(code('skill_import_invalid'));
    expect(() => run('a.md', new Uint8Array([0xff, 0xfe, 0x00]))).toThrow(code('skill_import_invalid'));
    expect(() => md('a.txt', 'body')).toThrow(code('skill_import_invalid'));
    expect(() => md('a.md', 'x'.repeat(32_001))).toThrow(code('skill_import_too_large'));
    expect(() => md('a.md', 'x'.repeat(256 * 1024 + 1))).toThrow(code('skill_import_too_large'));
  });
});

describe('skill import: zip', () => {
  it('takes the root SKILL.md and only lists everything else', () => {
    const draft = zip({
      'SKILL.md': SKILL,
      'README.md': 'readme',
      'scripts/detect.sh': '#!/bin/sh\necho no',
      'scripts/notes.md': 'inside scripts',
      'helper.py': 'print(1)',
      'tool.exe': new Uint8Array([0, 1, 2]),
      'logo.png': new Uint8Array([1]),
    });
    expect(draft.name).toBe('flaky-test-patterns');
    expect(draft.ignoredFiles).toEqual(
      expect.arrayContaining([
        { path: 'README.md', reason: 'unsupported' },
        { path: 'scripts/detect.sh', reason: 'executable' },
        { path: 'scripts/notes.md', reason: 'executable' },
        { path: 'helper.py', reason: 'executable' },
        { path: 'tool.exe', reason: 'executable' },
        { path: 'logo.png', reason: 'unsupported' },
      ]),
    );
    expect(draft.ignoredFiles).toHaveLength(6);
  });

  it('takes SKILL.md of the only top-level folder, ignoring macOS resource forks', () => {
    const draft = zip({
      'my-skill/SKILL.md': 'body',
      'my-skill/other.md': 'other',
      '__MACOSX/my-skill/._SKILL.md': 'junk',
    });
    expect(draft).toMatchObject({ name: 'my-skill', body: 'body' });
    expect(draft.ignoredFiles.map((f) => f.path)).toContain('my-skill/other.md');
  });

  it('without SKILL.md takes the only markdown file', () => {
    const draft = zip({ 'docs/rubric.md': 'the rubric', 'scripts/x.sh': 'x' });
    expect(draft).toMatchObject({ name: 'rubric', body: 'the rubric' });
  });

  it('refuses an archive with no markdown, or several and no SKILL.md', () => {
    expect(() => zip({ 'scripts/detect.sh': 'x', 'a.txt': 'y' })).toThrow(
      code('skill_import_no_markdown'),
    );
    expect(() => zip({ 'a.md': 'a', 'b.md': 'b' })).toThrow(code('skill_import_no_markdown'));
    expect(() => zip({ 'one/SKILL.md': 'a', 'two/SKILL.md': 'b' })).toThrow(
      code('skill_import_no_markdown'),
    );
  });

  it('never decompresses an unused entry', () => {
    // An unused entry with an unsupported compression method would throw if read.
    const archive = zipSync({ 'SKILL.md': strToU8('body'), 'zzz.bin': strToU8('data') });
    const view = new DataView(archive.buffer, archive.byteOffset);
    let seen = 0;
    for (let at = 0; at + 46 <= archive.length; at++) {
      if (view.getUint32(at, true) === 0x02014b50 && ++seen === 2) view.setUint16(at + 10, 99, true);
    }
    expect(run('a.zip', archive).body).toBe('body');
  });

  it('enforces the archive size and entry count limits', () => {
    expect(() => run('a.zip', new Uint8Array(2 * 1024 * 1024 + 1))).toThrow(
      code('skill_import_too_large'),
    );
    const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`f${i}.txt`, 'x']));
    expect(() => zip({ ...many, 'SKILL.md': 'body' })).toThrow(code('skill_import_too_large'));
    delete many['f0.txt'];
    expect(zip({ ...many, 'SKILL.md': 'body' }).ignoredFiles).toHaveLength(199);
  });

  it('stops a zip bomb, both when it declares its size and when it lies', () => {
    const bomb = zipSync({ 'SKILL.md': new Uint8Array(50 * 1024 * 1024).fill(97) });
    expect(bomb.byteLength).toBeLessThan(2 * 1024 * 1024);
    expect(() => run('a.zip', bomb)).toThrow(code('skill_import_too_large'));
    expect(() => run('a.zip', lieAboutSize(bomb, 10))).toThrow(code('skill_import_too_large'));
  });

  it('applies the size limit to stored (uncompressed) entries that lie', () => {
    const stored = zipSync({ 'SKILL.md': new Uint8Array(300 * 1024).fill(97) }, { level: 0 });
    expect(() => run('a.zip', lieAboutSize(stored, 10))).toThrow(code('skill_import_too_large'));
  });

  it('rejects files that are not a zip, truncated or corrupt', () => {
    expect(() => md('a.zip', 'not a zip at all, just text')).toThrow(code('skill_import_invalid'));
    expect(() => run('a.zip', new Uint8Array(3))).toThrow(code('skill_import_invalid'));
    const good = zipSync({ 'SKILL.md': strToU8('body '.repeat(2000)) });
    const broken = good.slice();
    // Damage the deflate stream (it starts after the 30-byte header and the name).
    broken.fill(0xff, 38, 60);
    expect(() => run('a.zip', broken)).toThrow(code('skill_import_invalid'));
  });

  it('reads a large legitimate entry whole', () => {
    const body = Array.from({ length: 2000 }, (_, i) => `line ${i * 7919}`).join('\n');
    expect(zip({ 'SKILL.md': body }).body).toBe(body);
  });
});
