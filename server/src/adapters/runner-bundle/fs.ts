import { readFile } from 'node:fs/promises';
import type { RunnerBundleSource } from '@devdigest/shared';

/** Reads the built agent-runner bundle from disk. Absent file → `null`. */
export class FsRunnerBundleSource implements RunnerBundleSource {
  constructor(readonly location: string) {}

  async read(): Promise<string | null> {
    try {
      return await readFile(this.location, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }
}
