import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildConventionSamples } from '../src/modules/conventions/samples.js';
import {
  CONFIG_FILE_MAX_BYTES,
  RANKED_FILE_MAX_BYTES,
  RANKED_FILE_MAX_LINES,
} from '../src/modules/conventions/constants.js';

describe('buildConventionSamples', () => {
  let base: string;
  let clone: string;

  beforeAll(async () => {
    base = await mkdtemp(join(tmpdir(), 'dd-conventions-samples-'));
    clone = join(base, 'clone');
    await mkdir(join(clone, 'src'), { recursive: true });

    // Only some config files present — the rest must be silently skipped.
    await writeFile(join(clone, 'tsconfig.json'), '{"compilerOptions":{"strict":true}}\n');
    await writeFile(join(clone, '.prettierrc.json'), '{"semi":true}\n');

    // A config file over the byte cap, to assert truncation (not refusal).
    await writeFile(join(clone, '.editorconfig'), 'x'.repeat(CONFIG_FILE_MAX_BYTES * 2));

    // Ranked source files: one small, one over both the byte and line caps.
    await writeFile(join(clone, 'src', 'small.ts'), 'export const ok = 1;\n');
    const bigLines = Array.from({ length: RANKED_FILE_MAX_LINES * 2 }, (_, i) => `const x${i} = ${i};`);
    await writeFile(join(clone, 'src', 'big.ts'), bigLines.join('\n') + '\n');

    // A symlink inside the clone escaping outside it.
    await writeFile(join(base, 'secret.env'), 'SECRET=leaked\n');
    await symlink(join(base, 'secret.env'), join(clone, 'src', 'evil.ts'));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('skips missing config files silently and keeps present ones', async () => {
    const samples = await buildConventionSamples(clone, []);
    const paths = samples.map((s) => s.path);
    expect(paths).toContain('tsconfig.json');
    expect(paths).toContain('.prettierrc.json');
    // Not present in the clone, and not an error.
    expect(paths).not.toContain('.eslintrc.json');
    expect(paths).not.toContain('eslint.config.js');
  });

  it('truncates a config file to the byte cap', async () => {
    const samples = await buildConventionSamples(clone, []);
    const editorconfig = samples.find((s) => s.path === '.editorconfig');
    expect(editorconfig).toBeDefined();
    expect(Buffer.byteLength(editorconfig!.content, 'utf8')).toBeLessThanOrEqual(CONFIG_FILE_MAX_BYTES);
  });

  it('reads the given ranked paths and truncates to the byte/line caps', async () => {
    const samples = await buildConventionSamples(clone, ['src/small.ts', 'src/big.ts']);
    const small = samples.find((s) => s.path === 'src/small.ts');
    const big = samples.find((s) => s.path === 'src/big.ts');
    expect(small?.content).toBe('export const ok = 1;\n');
    expect(big).toBeDefined();
    expect(Buffer.byteLength(big!.content, 'utf8')).toBeLessThanOrEqual(RANKED_FILE_MAX_BYTES);
    expect(big!.content.split('\n').length).toBeLessThanOrEqual(RANKED_FILE_MAX_LINES);
  });

  it('refuses a ranked path that is a symlink escaping the clone', async () => {
    const samples = await buildConventionSamples(clone, ['src/evil.ts']);
    expect(samples.find((s) => s.path === 'src/evil.ts')).toBeUndefined();
    expect(JSON.stringify(samples)).not.toContain('leaked');
  });

  it('skips a ranked path that does not exist', async () => {
    const samples = await buildConventionSamples(clone, ['src/missing.ts']);
    expect(samples.find((s) => s.path === 'src/missing.ts')).toBeUndefined();
  });
});
