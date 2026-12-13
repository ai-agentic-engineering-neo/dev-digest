import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EvalExpectation, EvalExpectations } from '@devdigest/shared';

const here = dirname(fileURLToPath(import.meta.url));
const serverRoot = join(here, '../src/vendor/shared');
const clientRoot = join(here, '../../client/src/vendor/shared');

function walk(root: string, dir = ''): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const rel = join(dir, name);
    return statSync(join(root, rel)).isDirectory() ? walk(root, rel) : [rel];
  });
}

describe('@devdigest/shared copies', () => {
  it('server AC-55: both trees have identical files and bytes', () => {
    const server = walk(serverRoot).sort();
    const client = walk(clientRoot).sort();
    expect(client).toEqual(server);
    for (const rel of server) {
      expect(readFileSync(join(clientRoot, rel), 'utf8'), rel).toBe(
        readFileSync(join(serverRoot, rel), 'utf8'),
      );
    }
  });
});

describe('eval expectations', () => {
  const ok = { file: 'a.ts', start_line: 3 };
  it('rejects end_line < start_line', () => {
    expect(EvalExpectation.safeParse({ ...ok, end_line: 2 }).success).toBe(false);
    expect(EvalExpectation.safeParse({ ...ok, end_line: 3 }).success).toBe(true);
  });
  it('rejects 0 and 21 items', () => {
    expect(EvalExpectations.safeParse([]).success).toBe(false);
    expect(EvalExpectations.safeParse(Array.from({ length: 21 }, () => ok)).success).toBe(false);
    expect(EvalExpectations.safeParse([ok]).success).toBe(true);
  });
});
