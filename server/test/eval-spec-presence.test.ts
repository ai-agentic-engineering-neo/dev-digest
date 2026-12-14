import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';

describe('eval spec presence (AC-67)', () => {
  it('has the spec file the verify:l06 check names', () => {
    // The repository root specs/ folder holds the approved spec.
    expect(existsSync(new URL('../../specs/2026-12-09-eval-pipeline.md', import.meta.url))).toBe(true);
  });
});
