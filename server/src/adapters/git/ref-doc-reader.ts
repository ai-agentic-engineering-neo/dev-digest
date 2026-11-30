import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GitClient, RepoRef } from '@devdigest/shared';
import { isSafeDocPath, type RepoDocReader } from '../../modules/intent/ports.js';
import { readContainedFile } from '../../platform/contained-read.js';

const execFileP = promisify(execFile);
const GIT_ENV = {
  PATH: process.env.PATH ?? '',
  HOME: process.env.HOME ?? '',
  GIT_TERMINAL_PROMPT: '0',
};

/**
 * Reads PR docs from the local clone: blob at the PR head sha (fetching the
 * PR head once if absent), else the default-branch working tree. Uses
 * `git cat-file` through execFile (no shell) since GitClient has no such
 * method and the vendored interface is mirrored, so it is not extended.
 */
export class GitRefDocReader implements RepoDocReader {
  constructor(private readonly git: Pick<GitClient, 'clonePathFor' | 'fetchPullHead'>) {}

  async readDoc(
    repo: RepoRef,
    headSha: string,
    prNumber: number,
    path: string,
    maxBytes: number,
  ): Promise<{ text: string; ref: 'head' | 'default-branch' } | null> {
    if (!isSafeDocPath(path) || !/^[0-9a-f]{7,64}$/i.test(headSha)) return null;
    let cwd: string;
    try {
      cwd = this.git.clonePathFor(repo);
    } catch {
      return null;
    }
    const spec = `${headSha}:${path}`;

    let blob = await this.blobAt(cwd, spec, maxBytes);
    if (blob === 'missing') {
      try {
        await this.git.fetchPullHead(repo, prNumber);
      } catch {
        /* offline / no access: fall through to the working tree */
      }
      blob = await this.blobAt(cwd, spec, maxBytes);
    }
    if (typeof blob === 'string' && blob !== 'missing' && blob !== 'too_big') {
      return { text: blob, ref: 'head' };
    }
    if (blob === 'too_big') return null;

    const text = await readContainedFile(cwd, path, { maxBytes });
    return text === null ? null : { text, ref: 'default-branch' };
  }

  private async blobAt(cwd: string, spec: string, maxBytes: number): Promise<string | 'missing' | 'too_big'> {
    try {
      const { stdout: size } = await execFileP('git', ['cat-file', '-s', spec], { cwd, env: GIT_ENV, timeout: 10_000 });
      if (Number(size.trim()) > maxBytes) return 'too_big';
      const { stdout } = await execFileP('git', ['cat-file', 'blob', spec], {
        cwd,
        env: GIT_ENV,
        timeout: 10_000,
        maxBuffer: maxBytes + 1024,
      });
      return stdout;
    } catch {
      return 'missing';
    }
  }
}
