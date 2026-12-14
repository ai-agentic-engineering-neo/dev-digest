import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FsRunnerBundleSource } from './fs.js';

describe('FsRunnerBundleSource', () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('returns the file contents when the bundle exists', async () => {
    dir = await mkdtemp(join(tmpdir(), 'bundle-'));
    const file = join(dir, 'index.js');
    await writeFile(file, 'console.log(1)');
    // The bundle text is returned verbatim.
    expect(await new FsRunnerBundleSource(file).read()).toBe('console.log(1)');
  });

  it('returns null when the file is absent', async () => {
    dir = await mkdtemp(join(tmpdir(), 'bundle-'));
    // A missing bundle is null, not an error.
    expect(await new FsRunnerBundleSource(join(dir, 'nope.js')).read()).toBeNull();
  });

  it('rethrows errors other than ENOENT', async () => {
    dir = await mkdtemp(join(tmpdir(), 'bundle-'));
    // Reading a directory fails with EISDIR, which must not be swallowed.
    await expect(new FsRunnerBundleSource(dir).read()).rejects.toThrow();
  });
});
