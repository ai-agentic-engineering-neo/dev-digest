import { describe, it, expect } from 'vitest';
import { cleanText } from '../src/modules/brief/domain/text.js';

describe('cleanText internals', () => {
  it('does not split a surrogate pair when truncating', () => {
    const t = cleanText('a😀😀😀', 3)!;
    expect(t.endsWith('…')).toBe(true);
    expect(t).not.toMatch(/[\ud800-\udbff]…$/);
  });
  it('removes newlines and tabs as control characters', () => {
    expect(cleanText('a\nb\tc', 10)).toBe('abc');
  });
});
