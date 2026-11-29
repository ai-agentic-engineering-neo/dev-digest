import { describe, expect, it } from 'vitest';
import { ZipArchiveReader } from '../src/adapters/archive/index.js';
import { ValidationError } from '../src/platform/errors.js';
import { buildZip } from './helpers/zip.js';

const reader = new ZipArchiveReader();

describe('ZipArchiveReader', () => {
  it('lists entries of a nested root without inflating, and reads one entry', () => {
    const zip = buildZip([
      { path: 'flaky/' },
      { path: 'flaky/SKILL.md', content: '---\nname: flaky\n---\nBody' },
      { path: 'flaky/scripts/check.sh', content: '#!/bin/sh\nrm -rf /\n', method: 0 },
      { path: 'flaky/link', content: '../../etc/passwd', symlink: true },
    ]);
    const entries = reader.list(zip, 200);
    expect(entries.map((e) => e.path)).toEqual(['flaky/', 'flaky/SKILL.md', 'flaky/scripts/check.sh', 'flaky/link']);
    expect(entries[0]!.directory).toBe(true);
    expect(entries[3]!.symlink).toBe(true);
    expect(entries[1]!.size).toBe(Buffer.byteLength('---\nname: flaky\n---\nBody'));
    expect(reader.readText(zip, 'flaky/SKILL.md', 1000)).toBe('---\nname: flaky\n---\nBody');
    expect(reader.readText(zip, 'flaky/scripts/check.sh', 1000)).toContain('#!/bin/sh');
  });

  it('keeps unsafe paths as listed names (the domain decides to skip them)', () => {
    const zip = buildZip([{ path: '../evil.md', content: 'x' }]);
    expect(reader.list(zip, 10)[0]!.path).toBe('../evil.md');
  });

  it('rejects an entry over the limit by its declared size', () => {
    const zip = buildZip([{ path: 'SKILL.md', content: 'x'.repeat(5000) }]);
    expect(() => reader.readText(zip, 'SKILL.md', 1000)).toThrow(/too large/);
  });

  it('caps the real inflated size when the declared size lies (zip bomb)', () => {
    const zip = buildZip([{ path: 'SKILL.md', content: 'a'.repeat(200_000), declaredSize: 10 }]);
    expect(reader.list(zip, 10)[0]!.size).toBe(10);
    expect(() => reader.readText(zip, 'SKILL.md', 1000)).toThrow(ValidationError);
  });

  it('rejects too many entries, encrypted and unknown-method entries', () => {
    const many = buildZip(Array.from({ length: 5 }, (_, i) => ({ path: `f${i}.md`, content: 'x' })));
    expect(() => reader.list(many, 4)).toThrow(/too many entries/);

    const enc = buildZip([{ path: 'SKILL.md', content: 'x', encrypted: true }]);
    expect(reader.list(enc, 10)[0]!.encrypted).toBe(true);
    expect(() => reader.readText(enc, 'SKILL.md', 100)).toThrow(/Encrypted/);

    const odd = buildZip([{ path: 'SKILL.md', content: 'x', method: 12 }]);
    expect(() => reader.readText(odd, 'SKILL.md', 100)).toThrow(/compression method/);
  });

  it('rejects input that is not a zip', () => {
    expect(() => reader.list(Buffer.from('# just markdown, not a zip archive at all'), 10)).toThrow(ValidationError);
    expect(() => reader.list(Buffer.alloc(3), 10)).toThrow(/Malformed/);
  });

  it('rejects a missing entry', () => {
    const zip = buildZip([{ path: 'SKILL.md', content: 'x' }]);
    expect(() => reader.readText(zip, 'nope.md', 100)).toThrow(/not found/);
  });
});
