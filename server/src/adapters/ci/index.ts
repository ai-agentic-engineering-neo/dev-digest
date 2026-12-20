/**
 * ci adapters — the YAML writer, the zip writer and the runner bundle reader
 * behind the ci module's ports. `yaml`, `fflate` and `node:fs` live only here.
 */
import { readFile } from 'node:fs/promises';
import { zipSync, strToU8 } from 'fflate';
import { stringify } from 'yaml';
import type { RunnerBundle, YamlWriter, ZipWriter } from '../../modules/ci/ports.js';

/** How long a "not built yet" answer is cached, so a fresh build is picked up. */
const MISSING_CACHE_MS = 5_000;

export class YamlTextWriter implements YamlWriter {
  stringify(value: unknown): string {
    return stringify(value, { lineWidth: 0 });
  }
}

export class FflateZipWriter implements ZipWriter {
  zip(files: { path: string; contents: string }[]): Uint8Array {
    const entries: Record<string, Uint8Array> = {};
    for (const f of files) entries[f.path] = strToU8(f.contents);
    return zipSync(entries);
  }
}

/** Reads the built runner once and caches the text; a missing file is cached for 5 s only. */
export class FileRunnerBundle implements RunnerBundle {
  private text: string | undefined;
  private missingAt = 0;

  constructor(
    private path: string,
    private now: () => number = Date.now,
  ) {}

  async read(): Promise<string | null> {
    if (this.text !== undefined) return this.text;
    if (this.missingAt && this.now() - this.missingAt < MISSING_CACHE_MS) return null;
    try {
      this.text = await readFile(this.path, 'utf8');
      this.missingAt = 0;
      return this.text;
    } catch (err) {
      if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'ENOENT') {
        this.missingAt = this.now();
        return null;
      }
      throw err;
    }
  }
}
