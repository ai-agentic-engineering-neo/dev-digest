import { describe, it, expect } from 'vitest';
import { roleLabel } from './example.js';

describe('roleLabel', () => {
  it('returns known labels', () => {
    expect(roleLabel('core')).toBe('Core logic');
    expect(roleLabel('tests')).toBe('Tests');
    expect(roleLabel('wiring')).toBe('Wiring');
    expect(roleLabel('docs')).toBe('Docs');
    expect(roleLabel('boilerplate')).toBe('Boilerplate');
  });

  it('falls back to the raw role for unknown values', () => {
    expect(roleLabel('unknown')).toBe('unknown');
  });
});
