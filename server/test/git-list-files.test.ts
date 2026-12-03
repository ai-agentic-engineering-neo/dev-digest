import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';

/**
 * SimpleGitClient.listFiles on a real temp git repo: tracked-only, glob
 * semantics, and the S6 containment rule (symlinks leaving the clone are skipped).
 */
const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });

let work: string;
let client: SimpleGitClient;
const REF = { owner: 'acme', name: 'widgets' };

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-list-files-'));
  const cloneDir = join(work, 'clones');
  const repo = join(cloneDir, REF.owner, REF.name);
  await mkdir(repo, { recursive: true });
  run(repo, 'init', '-q', '-b', 'main');
  run(repo, 'config', 'user.email', 't@example.com');
  run(repo, 'config', 'user.name', 't');

  await writeFile(join(repo, 'CLAUDE.md'), 'rules');
  await mkdir(join(repo, 'pkg'));
  await writeFile(join(repo, 'pkg', 'CLAUDE.md'), 'pkg rules');
  await mkdir(join(repo, 'a', 'b'), { recursive: true });
  await writeFile(join(repo, 'a', 'b', 'CLAUDE.md'), 'too deep for `*/`');
  await mkdir(join(repo, 'docs'));
  await writeFile(join(repo, 'docs', 'CONTRIBUTING.md'), 'contribute');
  // A tracked symlink whose target lives outside the clone (S6).
  const secret = join(work, 'secret.md');
  await writeFile(secret, 'TOP SECRET');
  await symlink(secret, join(repo, 'AGENTS.md'));
  run(repo, 'add', '-A');
  run(repo, 'commit', '-q', '-m', 'init');
  // Untracked: must never be listed.
  await mkdir(join(repo, 'untracked'));
  await writeFile(join(repo, 'untracked', 'CLAUDE.md'), 'untracked');

  client = new SimpleGitClient(cloneDir);
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient.listFiles', () => {
  it('lists tracked files matching glob pathspecs with their size; skips untracked files and escaping symlinks', async () => {
    const out = await client.listFiles(REF, ['CLAUDE.md', 'AGENTS.md', '*/CLAUDE.md', 'docs/CONTRIBUTING*']);

    expect(out.map((f) => f.path).sort()).toEqual(['CLAUDE.md', 'docs/CONTRIBUTING.md', 'pkg/CLAUDE.md']);
    expect(out.find((f) => f.path === 'CLAUDE.md')?.bytes).toBe(5);
    // `*` must not cross `/` (a/b/CLAUDE.md) and the escaping AGENTS.md symlink is dropped.
    expect(out.map((f) => f.path)).not.toContain('a/b/CLAUDE.md');
    expect(out.map((f) => f.path)).not.toContain('AGENTS.md');
  });

  it('never passes pathspec magic, absolute paths or traversal to git', async () => {
    expect(await client.listFiles(REF, [':(top)*', '/etc/passwd', '../*', '', 'a\0b'])).toEqual([]);
  });

  it('rejects when the clone is absent (the caller turns that into clone_available:false)', async () => {
    await expect(client.listFiles({ owner: 'acme', name: 'missing' }, ['CLAUDE.md'])).rejects.toBeDefined();
  });
});
