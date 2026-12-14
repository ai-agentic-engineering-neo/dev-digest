import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('eval contracts parity (AC-65, AC-75)', () => {
  it('keeps contracts/eval.ts byte-identical in server and client vendor/shared', () => {
    // Any drift between the two copies fails here.
    const server = read('../src/vendor/shared/contracts/eval.ts');
    const client = read('../../client/src/vendor/shared/contracts/eval.ts');
    expect(client).toBe(server);
  });
});
