import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDirectRunOf } from './index.js';

describe('isDirectRunOf', () => {
  it('matches paths with spaces, non-ASCII chars and symlinks; false when argv1 is missing', () => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'runner-')));
    try {
      const dir = path.join(root, 'my dir é');
      mkdirSync(dir);
      const file = path.join(dir, 'index.js');
      writeFileSync(file, '');
      const link = path.join(root, 'link.js');
      symlinkSync(file, link);
      const url = pathToFileURL(file).href;

      expect(isDirectRunOf(url, file)).toBe(true);
      expect(isDirectRunOf(url, link)).toBe(true);
      expect(isDirectRunOf(url, undefined)).toBe(false);
      expect(isDirectRunOf(url, path.join(root, 'missing.js'))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
