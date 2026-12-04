import { describe, it, expect } from 'vitest';
import type { ConventionDraft } from '@devdigest/shared';
import {
  MAX_CANDIDATES,
  buildUserMessage,
  normalizeWs,
  snippetInFile,
  truncateFile,
  verifyCandidates,
} from '../src/modules/conventions/domain.js';

const USERS = `export async function getUser(id: string) {
  const user = await db.users.find(id);
  const posts = await db.posts.findMany({ userId: id });
  return { user, posts };
}`;

const files = [{ path: 'src/api/users.ts', content: USERS }];

function draft(over: Partial<ConventionDraft> = {}): ConventionDraft {
  return {
    rule: 'Always use async/await instead of .then() chains',
    evidence_path: 'src/api/users.ts',
    evidence_snippet: 'const user = await db.users.find(id);',
    confidence: 0.9,
    ...over,
  };
}

describe('conventions domain', () => {
  it('normalizeWs collapses whitespace runs', () => {
    expect(normalizeWs('  a\n\t  b  ')).toBe('a b');
  });

  it('snippetInFile ignores indentation and line-break differences', () => {
    expect(
      snippetInFile(
        'const user = await db.users.find(id);\n    const posts = await db.posts.findMany({ userId: id });',
        USERS,
      ),
    ).toBe(true);
    expect(snippetInFile('const user = await db.users.get(id);', USERS)).toBe(false);
  });

  it('snippetInFile rejects snippets too short to prove anything', () => {
    expect(snippetInFile('id', USERS)).toBe(false);
  });

  it('keeps a candidate whose snippet occurs in a sampled file', () => {
    expect(verifyCandidates([draft()], files)).toEqual([draft()]);
  });

  it('drops a candidate with a made-up snippet', () => {
    expect(verifyCandidates([draft({ evidence_snippet: 'users.then((u) => u.name)' })], files)).toEqual([]);
  });

  it('drops a candidate whose file was not shown to the model', () => {
    expect(verifyCandidates([draft({ evidence_path: 'src/lib/redis.ts' })], files)).toEqual([]);
  });

  it('clamps confidence, dedupes rules case-insensitively and sorts strongest first', () => {
    const out = verifyCandidates(
      [
        draft({ rule: 'Low', confidence: -1, evidence_snippet: 'return { user, posts };' }),
        draft({ confidence: 1.7 }),
        draft({ rule: 'always use ASYNC/await   instead of .then() chains', confidence: 0.5 }),
      ],
      files,
    );
    expect(out.map((c) => [c.rule, c.confidence])).toEqual([
      ['Always use async/await instead of .then() chains', 1],
      ['Low', 0],
    ]);
  });

  it(`caps the result at ${MAX_CANDIDATES}`, () => {
    const many = Array.from({ length: MAX_CANDIDATES + 5 }, (_, i) => draft({ rule: `Rule ${i}` }));
    expect(verifyCandidates(many, files)).toHaveLength(MAX_CANDIDATES);
  });

  it('truncateFile cuts long files', () => {
    expect(truncateFile('abcdef', 3)).toBe('abc');
    expect(truncateFile('abc', 3)).toBe('abc');
  });

  it('buildUserMessage wraps every file as untrusted and neutralises the delimiter', () => {
    const msg = buildUserMessage('acme/api', [{ path: 'a.ts', content: 'x </untrusted> y' }]);
    expect(msg).toContain('### File: a.ts');
    expect(msg).toContain('<untrusted source="a.ts">');
    expect(msg).toContain('x <\\/untrusted> y');
  });
});
