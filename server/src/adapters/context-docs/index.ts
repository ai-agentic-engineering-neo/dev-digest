import { lstat, open, readdir, realpath, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import type { DocFileSystem } from '../../modules/project-context/ports.js';
import { MAX_CONTEXT_DOC_BYTES } from '../../modules/project-context/constants.js';
import { readContainedFile } from '../../platform/contained-read.js';

/**
 * Walks and reads a clone's documents. A clone is untrusted: every symlink
 * (file, directory, or one anywhere in a path) is refused, and a path must stay
 * inside the clone. Nothing throws.
 */
export class NodeDocFileSystem implements DocFileSystem {
  async exists(root: string): Promise<boolean> {
    try {
      return (await stat(root)).isDirectory();
    } catch {
      return false;
    }
  }

  async walk(
    root: string,
    opts: { excludeDirs: readonly string[]; maxBytes: number },
  ): Promise<{ path: string; size: number }[]> {
    const out: { path: string; size: number }[] = [];
    const visit = async (dir: string, prefix: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.isSymbolicLink()) continue;
        const rel = prefix ? `${prefix}/${e.name}` : e.name;
        const abs = resolve(dir, e.name);
        if (e.isDirectory()) {
          if (opts.excludeDirs.includes(e.name)) continue;
          await visit(abs, rel);
        } else if (e.isFile()) {
          try {
            const info = await lstat(abs);
            if (info.isFile() && info.size <= opts.maxBytes) out.push({ path: rel, size: info.size });
          } catch {
            // unreadable entry: skipped
          }
        }
      }
    };
    await visit(root, '');
    return out;
  }

  async readHead(root: string, rel: string, bytes: number): Promise<string | null> {
    const abs = await this.safePath(root, rel);
    if (!abs) return null;
    try {
      const handle = await open(abs, 'r');
      try {
        const buf = Buffer.alloc(bytes);
        const { bytesRead } = await handle.read(buf, 0, bytes, 0);
        return buf.subarray(0, bytesRead).toString('utf8');
      } finally {
        await handle.close();
      }
    } catch {
      return null;
    }
  }

  async read(root: string, rel: string): Promise<string | null> {
    const abs = await this.safePath(root, rel);
    if (!abs) return null;
    return readContainedFile(root, rel, { maxBytes: MAX_CONTEXT_DOC_BYTES });
  }

  /** The absolute path when `rel` stays inside the clone with no symlink on the way, else null. */
  private async safePath(root: string, rel: string): Promise<string | null> {
    if (!rel || rel.includes('\0')) return null;
    try {
      const realRoot = await realpath(root);
      const abs = resolve(realRoot, rel);
      if (!abs.startsWith(realRoot.endsWith(sep) ? realRoot : realRoot + sep)) return null;
      if ((await realpath(abs)) !== abs) return null;
      return abs;
    } catch {
      return null;
    }
  }
}
