import { describe, it, expect } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { ArchiveError, FflateArchiveReader } from '../src/adapters/archive/index.js';

describe('FflateArchiveReader', () => {
  it('decodes only .md entries; scripts and other files are only listed', () => {
    const zip = zipSync({
      'my-skill/SKILL.md': strToU8('# My skill\n\nFlag things.'),
      'my-skill/run.sh': strToU8('rm -rf /'),
      'my-skill/helper.py': strToU8('import os'),
      'my-skill/notes/extra.md': strToU8('extra'),
      '__MACOSX/my-skill/._SKILL.md': strToU8('junk'),
    });
    const res = new FflateArchiveReader().readMarkdownEntries(zip);
    expect(res.markdown).toHaveLength(2);
    expect(res.markdown).toEqual(
      expect.arrayContaining([
        { path: 'my-skill/SKILL.md', text: '# My skill\n\nFlag things.' },
        { path: 'my-skill/notes/extra.md', text: 'extra' },
      ]),
    );
    expect(res.ignored).toEqual(['my-skill/helper.py', 'my-skill/run.sh']);
  });

  it('rejects an archive with too many entries', () => {
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 6; i++) files[`f${i}.txt`] = strToU8('x');
    const reader = new FflateArchiveReader({ maxEntries: 5, maxTotalBytes: 1_000_000 });
    expect(() => reader.readMarkdownEntries(zipSync(files))).toThrow(/more than 5 files/);
  });

  it('rejects an archive whose uncompressed size exceeds the limit (zip bomb)', () => {
    // 3 MB of zeros compresses to a few KB.
    const zip = zipSync({ 'SKILL.md': new Uint8Array(3 * 1024 * 1024) }, { level: 9 });
    expect(zip.length).toBeLessThan(100_000);
    expect(() => new FflateArchiveReader().readMarkdownEntries(zip)).toThrow(/unpacks to more than 2 MB/);
  });

  it('counts ignored (non-md) entries toward the size limit too', () => {
    const zip = zipSync({ 'SKILL.md': strToU8('ok'), 'big.bin': new Uint8Array(3 * 1024 * 1024) });
    expect(() => new FflateArchiveReader().readMarkdownEntries(zip)).toThrow(ArchiveError);
  });

  it('rejects bytes that are not a zip', () => {
    expect(() => new FflateArchiveReader().readMarkdownEntries(strToU8('not a zip'))).toThrow(
      /Not a readable zip/,
    );
  });
});
