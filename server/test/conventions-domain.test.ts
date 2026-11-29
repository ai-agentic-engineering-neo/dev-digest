import { describe, it, expect } from 'vitest';
import { applyEdit, type Convention } from '../src/modules/conventions/domain/convention.js';
import { dedupeProposals } from '../src/modules/conventions/domain/dedupe.js';
import {
  verifyProposal,
  verifyProposals,
  type ProposedConvention,
} from '../src/modules/conventions/domain/evidence.js';
import {
  buildSampleInput,
  inputCandidates,
  type ReadCandidate,
} from '../src/modules/conventions/domain/sample-input.js';
import { buildSkillDraft } from '../src/modules/conventions/domain/skill-draft.js';

const files = [
  {
    path: 'src/a.ts',
    content: [
      "import { z } from 'zod';",
      '',
      'export function parseUser(input: unknown) {',
      '\treturn User.parse(input);',
      '}',
    ].join('\r\n'),
  },
];

const proposal = (over: Partial<ProposedConvention> = {}): ProposedConvention => ({
  rule: 'Parse input with zod',
  category: 'Validation',
  evidencePath: 'src/a.ts',
  evidenceSnippet: 'return User.parse(input);',
  confidence: 0.9,
  ...over,
});

describe('evidence', () => {
  it('takes the snippet and the line numbers from the file, ignoring whitespace', () => {
    const result = verifyProposal(
      proposal({
        evidenceSnippet: 'export function parseUser(input: unknown) {\n\n   return   User.parse(input);',
        confidence: 7,
      }),
      files,
    );
    expect(result).toMatchObject({
      startLine: 3,
      endLine: 4,
      evidenceSnippet: 'export function parseUser(input: unknown) {\n\treturn User.parse(input);',
      category: 'validation',
      confidence: 1,
    });
    expect(verifyProposal(proposal({ confidence: -1 }), files)).toMatchObject({
      startLine: 4,
      endLine: 4,
      confidence: 0,
    });
  });

  it('drops invented files, invented or non-contiguous snippets, traversal and short snippets', () => {
    const bad = [
      proposal({ evidencePath: 'src/invented.ts' }),
      proposal({ evidencePath: '../src/a.ts' }),
      proposal({ evidencePath: '/etc/passwd' }),
      proposal({ evidenceSnippet: 'return User.safeParse(input);' }),
      proposal({ evidenceSnippet: "import { z } from 'zod';\nreturn User.parse(input);" }),
      proposal({ evidenceSnippet: 'User.parse(' }),
      proposal({ rule: '  ' }),
    ];
    expect(verifyProposals([...bad, proposal()], files)).toMatchObject({
      dropped: bad.length,
      verified: [{ startLine: 4 }],
    });
  });

  it('rejects more than 20 lines', () => {
    const content = Array.from({ length: 21 }, (_, i) => `const value${i} = ${i};`).join('\n');
    const long = [{ path: 'src/a.ts', content }];
    expect(verifyProposal(proposal({ evidenceSnippet: content }), long)).toBeNull();
    const twenty = content.split('\n').slice(0, 20).join('\n');
    expect(verifyProposal(proposal({ evidenceSnippet: twenty }), long)?.endLine).toBe(20);
  });
});

describe('dedupe', () => {
  const item = (rule: string, evidencePath = 'tsconfig.json', startLine = 1, confidence = 0.5) => ({
    rule,
    evidencePath,
    startLine,
    endLine: startLine + 2,
    confidence,
  });

  it('keeps different rules on overlapping lines', () => {
    const batch = [item('Strict mode is enabled'), item('Modules resolve like a bundler', 'tsconfig.json', 2)];
    expect(dedupeProposals(batch, [])).toHaveLength(2);
  });

  it('drops repeats in a batch, keeping the most confident', () => {
    const batch = [
      item('Use named exports', 'a.ts'),
      item('use named exports.', 'b.ts', 1, 0.9),
      item('Always use named exports', 'b.ts', 2),
    ];
    expect(dedupeProposals(batch, [])).toEqual([batch[1]]);
  });

  it('drops repeats of decided rules: overlapping and similar, or near equal anywhere', () => {
    const decided = [item('Always use named exports', 'a.ts')];
    const batch = [
      item('Use named exports', 'a.ts', 3),
      item('always use NAMED exports', 'z.ts', 50),
      item('Use named exports', 'z.ts', 90),
    ];
    expect(dedupeProposals(batch, decided)).toEqual([batch[2]]);
  });
});

describe('dedupe against decided lines', () => {
  const item = (rule: string, startLine: number, endLine: number, evidencePath = 'a.ts') => ({
    rule,
    evidencePath,
    startLine,
    endLine,
    confidence: 0.5,
  });
  const decided = [item('Always use named exports', 3, 6)];

  it('drops a reworded proposal on exactly the lines of a decided rule', () => {
    expect(dedupeProposals([item('Экспортируй только по имени', 3, 6)], decided)).toEqual([]);
  });

  it('keeps a different rule on overlapping, unequal lines or on another path', () => {
    const batch = [
      item('Экспортируй только по имени', 3, 5),
      item('Документируй публичные функции', 4, 6),
      item('Проверяй входные данные', 3, 6, 'b.ts'),
    ];
    expect(dedupeProposals(batch, decided)).toHaveLength(batch.length);
  });

  it('keeps two different rules of one batch on the same lines', () => {
    const batch = [item('Strict mode is enabled', 1, 2), item('Modules resolve like a bundler', 1, 2)];
    expect(dedupeProposals(batch, [])).toHaveLength(2);
  });
});

describe('untrusted names', () => {
  it('does not send a file whose path has quotes, angle brackets or control characters', () => {
    const bad = ['a"b', "a'b", 'a`b', 'a<b', 'a>b', 'a\nb', 'a\rb', 'a\tb', 'a\u0085b', 'a\u2028b'];
    const good = ['app/[id]/page.tsx', 'app/(group)/@slot/a b.ts', 'src/файл.ts'];
    const samples = inputCandidates([...bad.map((name) => `src/${name}.ts`), ...good])
      .filter((c) => c.kind === 'sample')
      .map((c) => c.path);
    expect(samples).toEqual(good);
  });

  it('cuts the category to 40 characters', () => {
    expect(verifyProposal(proposal({ category: `${'a'.repeat(39)} bcd` }), files)?.category).toBe(
      'a'.repeat(39),
    );
    expect(verifyProposal(proposal({ category: 'x'.repeat(200) }), files)?.category).toHaveLength(40);
  });
});

describe('sample input', () => {
  const read = (path: string, content: string | null, kind: ReadCandidate['kind'] = 'sample') => ({
    path,
    content,
    kind,
  });

  it('lists root configs and the top 12 samples once', () => {
    const samples = Array.from({ length: 14 }, (_, i) => `src/${i}.ts`);
    const candidates = inputCandidates(['tsconfig.json', ...samples]);
    expect(candidates.filter((c) => c.kind === 'sample')).toHaveLength(11);
    expect(candidates.filter((c) => c.path === 'tsconfig.json')).toEqual([
      { path: 'tsconfig.json', kind: 'config' },
    ]);
    expect(candidates.map((c) => c.path)).toEqual(
      expect.arrayContaining(['.eslintrc.json', 'eslint.config.mjs', '.prettierrc', 'tsconfig.base.json']),
    );
  });

  it('skips unreadable and binary files and does not count configs', () => {
    const input = buildSampleInput([
      read('tsconfig.json', '{}', 'config'),
      read('missing.ts', null),
      read('bin.ts', 'a\0b'),
      read('minified.js', 'x'.repeat(9_000)),
    ]);
    expect(input).toEqual({ files: [{ path: 'tsconfig.json', content: '{}' }], sampleCount: 0 });
  });

  it('cuts at a line and respects the total', () => {
    const content = `${'x'.repeat(99)}\n`.repeat(100);
    const input = buildSampleInput(Array.from({ length: 12 }, (_, i) => read(`${i}.ts`, content)));
    expect(input.files[0]?.content).toHaveLength(7_999);
    expect(input.files.every((f) => f.content.endsWith('x'))).toBe(true);
    expect(input.files.reduce((sum, f) => sum + f.content.length, 0)).toBeLessThanOrEqual(60_000);
    expect(input.sampleCount).toBe(input.files.length);
  });
});

describe('convention edit and skill draft', () => {
  const convention: Convention = {
    id: '1',
    rule: 'Parse input with zod',
    category: 'validation',
    evidencePath: 'src/a.ts',
    evidenceSnippet: 'return User.parse(input);',
    startLine: 25,
    endLine: 25,
    evidenceSha: null,
    confidence: 0.9,
    status: 'pending',
    accepted: false,
  };

  it('keeps status and accepted in step', () => {
    const accepted = applyEdit(convention, { status: 'accepted' });
    expect(accepted.accepted).toBe(true);
    expect(applyEdit(accepted, { rule: 'new' })).toMatchObject({ status: 'accepted', accepted: true });
    expect(applyEdit(accepted, { status: 'rejected' }).accepted).toBe(false);
  });

  it('builds the body from accepted conventions only, grouped by category', () => {
    const draft = buildSkillDraft(
      [
        applyEdit(convention, { status: 'accepted' }),
        applyEdit({ ...convention, id: '2', rule: 'Rejected rule' }, { status: 'rejected' }),
        { ...convention, id: '3', rule: 'Pending rule' },
      ],
      'acme/api',
    );
    expect(draft).toEqual({
      name: 'repo-conventions',
      description: '1 house convention extracted from acme/api',
      conventionCount: 1,
      body: '# repo-conventions\n\nHouse conventions detected in this repo. Flag changes that violate any rule below and cite the offending `file:line`.\n\n## validation\n\nParse input with zod\nDetected in `src/a.ts:25-25`.\n',
    });
  });

  it('fails when nothing is accepted', () => {
    expect(() => buildSkillDraft([convention], 'acme/api')).toThrow(
      expect.objectContaining({ code: 'conventions_none_accepted' }),
    );
  });
});
