import { describe, it, expect } from 'vitest';
import { MockGitClient } from '../src/adapters/mocks.js';

describe('MockGitClient.listFiles', () => {
  const git = new MockGitClient({
    files: {
      'CLAUDE.md': 'héllo', // 6 bytes (é = 2)
      'pkg/CLAUDE.md': 'x',
      'a/b/CLAUDE.md': 'x',
      '.eslintrc.json': '{}',
      'src/app.ts': 'x',
    },
  });
  const ref = { owner: 'acme', name: 'api' };

  it('matches git-style globs: `*` does not cross `/`, other chars are literal', async () => {
    const out = await git.listFiles(ref, ['CLAUDE.md', '*/CLAUDE.md', '.eslintrc*']);
    expect(out.map((f) => f.path).sort()).toEqual(['.eslintrc.json', 'CLAUDE.md', 'pkg/CLAUDE.md']);
  });

  it('reports byte length, not character count, and returns nothing for no match', async () => {
    const [f] = await git.listFiles(ref, ['CLAUDE.md']);
    expect(f).toEqual({ path: 'CLAUDE.md', bytes: 6 });
    expect(await git.listFiles(ref, ['nothing*'])).toEqual([]);
    expect(await git.listFiles(ref, ['CLAUDEXmd'])).toEqual([]); // `.` is not a wildcard
  });
});
