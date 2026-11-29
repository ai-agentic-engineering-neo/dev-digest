import { describe, expect, it } from 'vitest';
import { SKILL_BODY_MAX } from '@devdigest/shared';
import {
  buildExtractionPrompt,
  buildSkillDraft,
  configCandidates,
  dedupeAgainst,
  evidenceUrl,
  findSnippet,
  normalizeRule,
  pickSkillName,
  truncateFile,
  verifyCandidates,
  type ConventionRecord,
  type ExtractedConvention,
  type SourceFile,
} from '../src/modules/conventions/domain.js';
import { MAX_CANDIDATES } from '../src/modules/conventions/constants.js';

const FILE = [
  "import { z } from 'zod';",
  '',
  'export function parseFee(input: unknown): Fee {',
  '  const parsed = FeeSchema.safeParse(input);',
  '',
  '  if (!parsed.success) {',
  "    throw new ValidationError('bad fee');",
  '  }',
  '  return parsed.data;',
  '}',
].join('\n');

const files: SourceFile[] = [{ path: 'src/fees.ts', kind: 'sample', content: FILE, truncated: false }];

const item = (over: Partial<ExtractedConvention> = {}): ExtractedConvention => ({
  rule: 'Validate input with Zod safeParse and throw ValidationError on failure',
  category: 'Error handling',
  evidence_path: 'src/fees.ts',
  evidence_snippet: '  if (!parsed.success) {\n    throw new ValidationError(\'bad fee\');\n  }',
  confidence: 0.8,
  ...over,
});

let seq = 0;
const record = (over: Partial<ConventionRecord> = {}): ConventionRecord => ({
  id: `c${++seq}`,
  repoId: 'r1',
  rule: 'Some rule',
  category: 'Naming',
  evidencePath: 'src/a.ts',
  evidenceSnippet: 'x',
  evidenceStartLine: 3,
  evidenceEndLine: 5,
  headSha: 'abc',
  confidence: 0.5,
  status: 'accepted',
  createdAt: new Date('2026-11-29T10:00:00Z'),
  ...over,
});

describe('findSnippet', () => {
  it('finds a snippet with different indentation', () => {
    expect(findSnippet(FILE, 'if (!parsed.success) {\nthrow new ValidationError(\'bad fee\');')).toEqual({
      start: 6,
      end: 7,
    });
  });

  it('ignores blank lines in the file and in the snippet', () => {
    // Lines 4 and 6 are separated by a blank line 5 in the file.
    const range = findSnippet(FILE, '\nconst parsed = FeeSchema.safeParse(input);\n\n\nif (!parsed.success) {\n');
    expect(range).toEqual({ start: 4, end: 6 });
  });

  it('returns the correct 1-based line range', () => {
    expect(findSnippet(FILE, 'return parsed.data;\n}')).toEqual({ start: 9, end: 10 });
    expect(findSnippet(FILE, "import { z } from 'zod';")).toEqual({ start: 1, end: 1 });
  });

  it('returns null when the snippet is not in the file', () => {
    expect(findSnippet(FILE, 'throw new Error("bad fee");')).toBeNull();
    expect(findSnippet(FILE, '   \n  ')).toBeNull();
  });

  it('strips line-number prefixes copied from the prompt', () => {
    expect(findSnippet(FILE, ' 9| return parsed.data;\n10| }')).toEqual({ start: 9, end: 10 });
  });
});

describe('verifyCandidates', () => {
  it('keeps grounded candidates with the file\'s own lines and range', () => {
    const { kept, dropped } = verifyCandidates([item()], files);
    expect(dropped).toBe(0);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ evidencePath: 'src/fees.ts', startLine: 6, endLine: 8, category: 'Error handling' });
    expect(kept[0]!.evidenceSnippet).toBe("  if (!parsed.success) {\n    throw new ValidationError('bad fee');\n  }");
  });

  it('rejects a path outside the files sent to the model', () => {
    const { kept, dropped } = verifyCandidates([item({ evidence_path: 'src/other.ts' })], files);
    expect(kept).toEqual([]);
    expect(dropped).toBe(1);
  });

  it('drops invented snippets, over-long rules and over-long snippets', () => {
    const long = Array.from({ length: 21 }, (_, i) => `line ${i}`).join('\n');
    const { kept, dropped } = verifyCandidates(
      [item({ evidence_snippet: 'nope();' }), item({ rule: 'x'.repeat(301) }), item({ evidence_snippet: long })],
      files,
    );
    expect(kept).toEqual([]);
    expect(dropped).toBe(3);
  });

  it(`considers at most ${MAX_CANDIDATES} candidates and clamps confidence`, () => {
    const many = Array.from({ length: MAX_CANDIDATES + 2 }, (_, i) => item({ rule: `Rule ${i}`, confidence: 7 }));
    const { kept, dropped } = verifyCandidates(many, files);
    expect(kept).toHaveLength(MAX_CANDIDATES);
    expect(dropped).toBe(2);
    expect(kept.every((k) => k.confidence === 1)).toBe(true);
  });
});

describe('dedupeAgainst', () => {
  const at = (rule: string, evidencePath = 'src/a.ts', startLine = 1, endLine = 1) => ({
    rule,
    evidencePath,
    startLine,
    endLine,
  });

  it('skips rules that match kept ones after normalization, and duplicates within the batch', () => {
    const { fresh, skipped } = dedupeAgainst(
      [
        at('Use  camelCase\nfor variables', 'src/a.ts', 1, 1),
        at('Prefer early returns', 'src/b.ts', 1, 2),
        at('prefer EARLY returns', 'src/c.ts', 5, 6),
      ],
      [at('use camelcase for variables', 'src/z.ts', 40, 41)],
    );
    expect(fresh.map((f) => f.rule)).toEqual(['Prefer early returns']);
    expect(skipped).toBe(2);
    expect(normalizeRule('  A\tB  ')).toBe('a b');
  });

  it('skips a reworded rule whose evidence overlaps a decided one', () => {
    const decided = [at('Client calls go through apiFetch', 'client/src/lib/api.ts', 8, 19)];
    const { fresh, skipped } = dedupeAgainst(
      [
        at('Define an ApiError class and an apiFetch wrapper', 'client/src/lib/api.ts', 8, 19), // same lines
        at('Errors carry an HTTP status', 'client/src/lib/api.ts', 15, 30), // overlaps 15–19
        at('Export a typed api object', 'client/src/lib/api.ts', 20, 25), // right after: kept
        at('Hooks live in lib/hooks', 'client/src/lib/hooks/index.ts', 8, 19), // other file: kept
      ],
      decided,
    );
    expect(fresh.map((f) => f.rule)).toEqual(['Export a typed api object', 'Hooks live in lib/hooks']);
    expect(skipped).toBe(2);
  });

  it('compares a decided row without a line range by rule only', () => {
    const { fresh } = dedupeAgainst(
      [at('Another rule', 'src/a.ts', 1, 50)],
      [{ rule: 'Old rule', evidencePath: 'src/a.ts', startLine: null, endLine: null }],
    );
    expect(fresh).toHaveLength(1);
  });
});

describe('configCandidates', () => {
  it('tries the root, then each top-level folder of the samples', () => {
    const paths = configCandidates(['server/src/app.ts', 'client/src/page.tsx', 'server/x.ts', 'root.ts']);
    expect(paths[0]).toBe('tsconfig.json');
    expect(paths).toContain('server/tsconfig.json');
    expect(paths).toContain('client/eslint.config.mjs');
    expect(paths.filter((p) => p === 'server/tsconfig.json')).toHaveLength(1);
    expect(paths.indexOf('server/tsconfig.json')).toBeLessThan(paths.indexOf('client/tsconfig.json'));
  });
});

describe('truncateFile', () => {
  it('cuts by line count and by bytes on a line boundary', () => {
    const text = Array.from({ length: 10 }, (_, i) => `line ${i}`).join('\n');
    expect(truncateFile(text, { maxLines: 3, maxBytes: 1000 })).toEqual({ content: 'line 0\nline 1\nline 2', truncated: true });
    expect(truncateFile(text, { maxBytes: 14 }).content).toBe('line 0\nline 1');
    expect(truncateFile('a\nb', { maxBytes: 100 })).toEqual({ content: 'a\nb', truncated: false });
  });
});

describe('buildExtractionPrompt', () => {
  it('sends files as marked, numbered, untrusted data', () => {
    const [system, user] = buildExtractionPrompt('acme/api', files);
    expect(system!.content).toMatch(/untrusted data/i);
    expect(user!.content).toContain('<<<FILE path="src/fees.ts" kind="sample">>>');
    expect(user!.content).toContain(" 6|   if (!parsed.success) {");
    expect(user!.content).toContain('<<<END FILE>>>');
  });
});

describe('evidenceUrl', () => {
  const repo = { fullName: 'acme/api', defaultBranch: 'main' };
  it('pins the link to the scanned commit', () => {
    expect(evidenceUrl(repo, 'abc123', 'src/a b.ts', 3, 7)).toBe('https://github.com/acme/api/blob/abc123/src/a%20b.ts#L3-L7');
  });
  it('falls back to the default branch without a sha', () => {
    expect(evidenceUrl(repo, null, 'src/a.ts', 1, 1)).toBe('https://github.com/acme/api/blob/main/src/a.ts#L1-L1');
  });
});

describe('pickSkillName', () => {
  it('uses repo-conventions, then <repo>-conventions, then a numeric suffix', () => {
    expect(pickSkillName('Payments-API', [])).toBe('repo-conventions');
    expect(pickSkillName('Payments-API', ['Repo-Conventions'])).toBe('payments-api-conventions');
    expect(pickSkillName('payments-api', ['repo-conventions', 'payments-api-conventions'])).toBe(
      'payments-api-conventions-2',
    );
  });
});

describe('buildSkillDraft', () => {
  const repo = { name: 'api', fullName: 'acme/api' };

  it('contains accepted rules only, grouped by category, with evidence refs', () => {
    const records = [
      record({ id: 'a1', rule: 'Name files in kebab-case', category: 'Naming', confidence: 0.9 }),
      record({ id: 'a2', rule: 'Throw ValidationError on bad input', category: 'Errors', evidencePath: 'src/e.ts' }),
      record({ id: 'a3', rule: 'Prefix hooks with use', category: 'Naming', confidence: 0.4 }),
      record({ id: 'r1', rule: 'REJECTED RULE', status: 'rejected' }),
      record({ id: 'p1', rule: 'PENDING RULE', status: 'pending' }),
      record({ id: 'a4', rule: 'Keep it simple', category: null, evidenceStartLine: null, evidenceEndLine: null }),
    ];
    const draft = buildSkillDraft(records, repo, []);
    expect(draft.name).toBe('repo-conventions');
    expect(draft.description).toBe('Flag changes that break the house conventions of acme/api');
    expect(draft.body).not.toContain('REJECTED RULE');
    expect(draft.body).not.toContain('PENDING RULE');
    expect(draft.body).toContain('## Naming\n- Name files in kebab-case\n  Evidence: `src/a.ts:3-5`\n- Prefix hooks with use');
    expect(draft.body).toContain('## Errors\n- Throw ValidationError on bad input\n  Evidence: `src/e.ts:3-5`');
    expect(draft.body).toContain('## General\n- Keep it simple\n  Evidence: `src/a.ts`');
    expect(draft.convention_ids.sort()).toEqual(['a1', 'a2', 'a3', 'a4']);
  });

  it('falls back to <repo>-conventions when the name is taken', () => {
    expect(buildSkillDraft([record()], repo, ['repo-conventions']).name).toBe('api-conventions');
  });

  it('keeps the body within SKILL_BODY_MAX and lists only the included rules', () => {
    const many = Array.from({ length: 400 }, (_, i) =>
      record({ id: `m${i}`, rule: `${'Rule text '.repeat(28)}${i}`, category: `Cat ${i % 7}` }),
    );
    const draft = buildSkillDraft(many, repo, []);
    expect(draft.body.length).toBeLessThanOrEqual(SKILL_BODY_MAX);
    expect(draft.convention_ids.length).toBeGreaterThan(0);
    expect(draft.convention_ids.length).toBeLessThan(400);
  });
});
