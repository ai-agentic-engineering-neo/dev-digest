import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SimpleGitClient, isSafeRelativePath, isSafeRef } from '../src/adapters/git/simple-git.js';

/**
 * M3 — `GitClient.readFileAt` reads a spec/plan at the PR head SHA from the
 * object store (not the working tree) and refuses author-controlled paths/refs
 * that could escape the repo or be parsed as git options.
 */

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
    .toString()
    .trim();

let work: string;
let cloneDir: string;
let firstSha: string;
let secondSha: string;
const repo = { owner: 'acme', name: 'specs' };

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-read-at-'));
  cloneDir = join(work, 'clones');
  const dest = join(cloneDir, 'acme', 'specs');
  await mkdir(join(dest, 'docs'), { recursive: true });
  run(dest, 'init', '-q', '-b', 'main');
  run(dest, 'config', 'user.email', 't@example.com');
  run(dest, 'config', 'user.name', 't');
  await writeFile(join(dest, 'docs', 'plan.md'), 'v1\n');
  run(dest, 'add', '.');
  run(dest, 'commit', '-q', '-m', 'v1');
  firstSha = run(dest, 'rev-parse', 'HEAD');
  await writeFile(join(dest, 'docs', 'plan.md'), 'v2\n');
  run(dest, 'commit', '-q', '-am', 'v2');
  secondSha = run(dest, 'rev-parse', 'HEAD');
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient.readFileAt', () => {
  it('reads the file as it was at the given commit', async () => {
    const client = new SimpleGitClient(cloneDir);
    expect(await client.readFileAt(repo, firstSha, 'docs/plan.md')).toBe('v1\n');
    expect(await client.readFileAt(repo, secondSha, 'docs/plan.md')).toBe('v2\n');
  });

  it('throws when the path does not exist at that commit', async () => {
    const client = new SimpleGitClient(cloneDir);
    await expect(client.readFileAt(repo, firstSha, 'docs/missing.md')).rejects.toThrow();
  });

  it.each(['/etc/passwd', '../secrets.md', 'docs/../../x.md', 'https://evil.example/x.md', 'C:\\x.md', '-p', 'docs//x.md', ''])(
    'rejects unsafe path %j before running git',
    async (path) => {
      const client = new SimpleGitClient(cloneDir);
      await expect(client.readFileAt(repo, firstSha, path)).rejects.toThrow(/Unsafe repository path/);
    },
  );

  it.each(['--output=/tmp/x', 'HEAD..main', 'a b', ''])('rejects unsafe ref %j', async (ref) => {
    const client = new SimpleGitClient(cloneDir);
    await expect(client.readFileAt(repo, ref, 'docs/plan.md')).rejects.toThrow(/Unsafe git ref/);
  });

  it('path/ref predicates', () => {
    expect(isSafeRelativePath('docs/specs/rate-limit.md')).toBe(true);
    expect(isSafeRelativePath('docs/./x.md')).toBe(false);
    expect(isSafeRef('a1b2c3d4')).toBe(true);
    expect(isSafeRef('feat/m3-intent')).toBe(true);
  });
});
