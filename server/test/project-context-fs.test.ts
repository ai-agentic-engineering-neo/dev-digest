/**
 * M5 project context — the filesystem adapter on a real temp dir
 * (server AC-4, AC-8, AC-18). TDD: fails until S9 creates the adapter.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeDocFileSystem } from '../src/adapters/context-docs/index.js';

const MAX = 2 * 1024 * 1024;

describe('NodeDocFileSystem', () => {
  let base: string;
  let clone: string;
  const fs = new NodeDocFileSystem();

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-ctxdocs-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'docs', 'x', 'y'), { recursive: true });
    await mkdir(join(clone, 'node_modules', 'x', 'docs'), { recursive: true });
    await mkdir(join(base, 'outside-dir'), { recursive: true });
    await writeFile(join(clone, 'docs', 'x', 'y', 'b.md'), '# B\nbody\n');
    await writeFile(join(clone, 'node_modules', 'x', 'docs', 'a.md'), '# hidden');
    await writeFile(join(base, 'outside.md'), '# outside');
    await writeFile(join(base, 'outside-dir', 'd.md'), '# dir');
    await symlink(join(base, 'outside.md'), join(clone, 'docs', 'link.md'));
    await symlink(join(base, 'outside-dir'), join(clone, 'docs', 'linkdir'));
    await writeFile(join(clone, 'docs', 'big.md'), 'x'.repeat(MAX + 1));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  const opts = { excludeDirs: ['node_modules', '.git', 'vendor'], maxBytes: MAX };

  it('walks regular files only: no excluded dir, symlink (file or dir) or oversize file', async () => {
    const out = await fs.walk(clone, opts);
    expect(out.map((f) => f.path)).toEqual(['docs/x/y/b.md']);
    expect(out[0]?.size).toBe(Buffer.byteLength('# B\nbody\n'));
  });

  it('reads a regular file and its head', async () => {
    expect(await fs.read(clone, 'docs/x/y/b.md')).toBe('# B\nbody\n');
    expect(await fs.readHead(clone, 'docs/x/y/b.md', 3)).toBe('# B');
  });

  it('refuses a symlinked file, a file behind a symlinked dir and a path outside the clone', async () => {
    expect(await fs.read(clone, 'docs/link.md')).toBeNull();
    expect(await fs.readHead(clone, 'docs/link.md', 100)).toBeNull();
    expect(await fs.read(clone, 'docs/linkdir/d.md')).toBeNull();
    expect(await fs.read(clone, '../outside.md')).toBeNull();
  });

  it('refuses an oversize file and a missing one', async () => {
    expect(await fs.read(clone, 'docs/big.md')).toBeNull();
    expect(await fs.read(clone, 'docs/nope.md')).toBeNull();
  });

  it('reports exists false for a missing root and never throws', async () => {
    expect(await fs.exists(clone)).toBe(true);
    expect(await fs.exists(join(base, 'missing'))).toBe(false);
    expect(await fs.walk(join(base, 'missing'), opts)).toEqual([]);
  });
});
