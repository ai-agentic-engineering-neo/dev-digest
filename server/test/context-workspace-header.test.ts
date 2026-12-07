import { describe, it, expect } from 'vitest';
import { readWorkspaceSlug } from '../src/modules/_shared/context.js';

const req = (headers: Record<string, string | string[] | undefined>) => ({ headers }) as never;

describe('readWorkspaceSlug', () => {
  it('returns the lower-cased slug from the header', () => {
    expect(readWorkspaceSlug(req({ 'x-devdigest-workspace': ' Acme-Team ' }))).toBe('acme-team');
  });

  it('takes the first value of a repeated header', () => {
    expect(readWorkspaceSlug(req({ 'x-devdigest-workspace': ['team-a', 'team-b'] }))).toBe('team-a');
  });

  it('returns null when the header is absent or malformed', () => {
    expect(readWorkspaceSlug(req({}))).toBeNull();
    expect(readWorkspaceSlug(req({ 'x-devdigest-workspace': 'drop table;' }))).toBeNull();
  });
});
