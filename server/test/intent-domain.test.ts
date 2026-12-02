/**
 * Intent domain rules: which links are followed, what goes to the model, how
 * confidence and staleness are decided. Pure: no I/O.
 */
import { describe, it, expect } from 'vitest';
import { deriveConfidence } from '../src/modules/intent/domain/confidence.js';
import {
  buildEvidence,
  cleanBody,
  effectiveFiles,
  isSubstantiveDescription,
  truncateDoc,
} from '../src/modules/intent/domain/evidence.js';
import type {
  ChangedFile,
  IntentSource,
  LinkedResult,
  PrIntent,
  PullInputs,
} from '../src/modules/intent/domain/intent.js';
import {
  docRef,
  issueRef,
  LINK_LIMITS,
  parseLinks,
  planLinks,
  type DocLink,
} from '../src/modules/intent/domain/links.js';
import { formatIntentSlot } from '../src/modules/intent/domain/prompt-slot.js';
import {
  breakUntrustedDelimiters,
  sanitizeExtraction,
} from '../src/modules/intent/domain/sanitize.js';
import {
  canonicalBaseInputs,
  canonicalInputs,
  canonicalPrInputs,
  isGitHubUnreachable,
} from '../src/modules/intent/domain/staleness.js';

const REPO = { owner: 'acme', name: 'api' };
const HEAD = 'a'.repeat(40);

const docs = (text: string) => planLinks(parseLinks(text, REPO, 7)).docs;
const paths = (links: DocLink[]) => links.map((d) => d.path);

const SUBSTANTIVE =
  'This change adds a token bucket rate limiter to every public endpoint so that one noisy ' +
  'client can no longer exhaust the shared database connection pool during traffic spikes.';

function pull(over: Partial<PullInputs> = {}): PullInputs {
  return {
    prId: 'pr-1',
    repo: REPO,
    number: 7,
    title: 'Add limiter',
    body: null,
    branch: 'feat/limiter',
    headSha: HEAD,
    commits: [],
    files: [],
    ...over,
  };
}

const file = (path: string, patch: string | null = '@@ -1 +1 @@\n+x'): ChangedFile => ({
  path,
  additions: 1,
  deletions: 0,
  patch,
});

describe('parseLinks', () => {
  it('reads a blob URL of the PR repository as a document, keeping its ref', () => {
    const links = parseLinks(
      'See https://github.com/Acme/API/blob/main/docs/design.md?plain=1#L3',
      REPO,
      7,
    );
    expect(links).toEqual([
      {
        type: 'doc',
        repo: REPO,
        path: 'docs/design.md',
        ref: 'main',
        supported: true,
        priority: true,
      },
    ]);
    expect(docRef(REPO, 'docs/design.md', HEAD, REPO)).toBe('docs/design.md@aaaaaaa');
  });

  it('keeps other owners, Jira and arbitrary URLs as external, without secrets', () => {
    const links = parseLinks(
      [
        'https://github.com/evil/api/blob/main/plan.md',
        'https://user:pw@jira.example.com/browse/AB-1?token=s',
        'https://github.com.evil.io/acme/api/issues/1',
        'evil/api#4',
        'https://github.com@evil.io/acme/api/issues/2',
      ].join('\n'),
      REPO,
      7,
    );
    expect(links.map((l) => l.type)).toEqual(Array(5).fill('external'));
    expect(JSON.stringify(links)).not.toMatch(/token=s|user:pw/);
  });

  it('reads links to another repository of the same owner', () => {
    const plan = planLinks(
      parseLinks(
        'acme/plans#3 https://github.com/acme/plans/blob/v2/q3/plan.md ' +
          'https://github.com/acme/web/pull/9 https://github.com/acme/api/issues/12',
        REPO,
        7,
      ),
    );
    expect(plan.external).toEqual([]);
    expect(plan.issues.map((i) => issueRef(i, REPO)).sort()).toEqual(
      ['#12', 'acme/plans#3', 'acme/web#9'].sort(),
    );
    expect(plan.docs[0]).toMatchObject({ repo: { owner: 'acme', name: 'plans' }, ref: 'v2' });
  });

  it('resolves relative paths and #N to the repository of the text', () => {
    const other = { owner: 'acme', name: 'plans' };
    const links = parseLinks('[the plan](./docs/x.md) and #7', other, 7, REPO);
    expect(links).toEqual([
      expect.objectContaining({ type: 'doc', repo: other, path: 'docs/x.md', ref: null }),
      { type: 'issue', repo: other, number: 7 },
    ]);
  });

  it('reads #N and excludes the number of the PR itself', () => {
    const links = parseLinks(
      'Closes #12, part of #7, acme/api#7 and https://github.com/acme/api/pull/7',
      REPO,
      7,
    );
    expect(links).toEqual([{ type: 'issue', repo: REPO, number: 12 }]);
  });

  it('rejects traversal, git metadata, absolute and quoted paths', () => {
    const text = [
      '../x.md',
      '.git/x.md',
      'docs/.GIT/x.md',
      '/etc/notes.txt',
      '[a](docs/../../x.md)',
      'https://github.com/acme/api/blob/main/%2e%2e/x.md',
      'https://github.com/acme/api/blob/%2e%2e/x.md',
      'https://github.com/acme/api/blob/main/a%22b.md',
      'https://github.com/acme/api/blob/main/a%3Cb.md',
      `docs/${'a'.repeat(300)}.md`,
    ].join('\n');
    expect(parseLinks(text, REPO, 7)).toEqual([]);
  });

  it('lists a blob link to code as unsupported and ignores relative code paths', () => {
    const plan = planLinks(
      parseLinks('src/app.ts https://github.com/acme/api/blob/main/src/app.ts', REPO, 7),
    );
    expect(plan.docs).toEqual([]);
    expect(paths(plan.unsupportedDocs)).toEqual(['src/app.ts']);
  });

  it('ignores links in HTML comments, fenced blocks and images', () => {
    const text = [
      '<!-- docs/hidden.md #1 -->',
      '```',
      'docs/fenced.md #2',
      '```',
      '~~~md',
      'docs/tilde.md',
      '~~~',
      '![screenshot](https://img.example.com/a.png)',
      'real: docs/real.md',
    ].join('\n');
    expect(paths(docs(text))).toEqual(['docs/real.md']);
    expect(planLinks(parseLinks(text, REPO, 7))).toMatchObject({ issues: [], external: [] });
  });

  it('keeps a document with an anchor as one link, not an issue', () => {
    expect(parseLinks('docs/a.md#3', REPO, 7)).toEqual([
      expect.objectContaining({ type: 'doc', path: 'docs/a.md' }),
    ]);
  });

  it('puts plan / spec documents first and marks the fourth as over the limit', () => {
    const plan = planLinks(
      parseLinks('a.md b.md c.md [the plan](d.md) specs/e.md', REPO, 7),
    );
    expect(paths(plan.docs)).toEqual(['d.md', 'specs/e.md', 'a.md']);
    expect(paths(plan.skippedDocs)).toEqual(['b.md', 'c.md']);
  });

  it('reads at most three issues and parses at most twenty links', () => {
    const text = Array.from({ length: 30 }, (_, i) => `#${i + 100}`).join(' ');
    const plan = planLinks(parseLinks(text, REPO, 7));
    expect(plan.issues).toHaveLength(3);
    expect(plan.skippedIssues).toHaveLength(17);
  });
});

/** Texts of one author that cost seconds with a backtracking pattern. */
describe('parseLinks on hostile text', () => {
  const SIZE = LINK_LIMITS.textChars;
  const fill = (unit: string, head = '', tail = '') =>
    head +
    unit.repeat(Math.ceil(SIZE / unit.length)).slice(0, SIZE - head.length - tail.length) +
    tail;

  // Quadratic matching takes 250 ms or more on these; linear matching a few ms.
  it.each([
    ['punctuation inside a URL', fill('.', 'https://example.com/', 'a')],
    ['unclosed image openings', fill('![')],
    ['images with an unclosed target', fill('![](')],
    ['unclosed img tags', fill('<img ')],
    ['a tilde run before a line separator', fill('~', '~~~', ' ')],
  ])('stays fast on %s', (_name, text) => {
    const started = performance.now();
    parseLinks(text, REPO, 7);
    expect(performance.now() - started).toBeLessThan(150);
  });

  it('reads no further than the text limit', () => {
    const text = `#1 ${'x '.repeat(SIZE / 2)}#2`;
    expect(parseLinks(text, REPO, 7)).toEqual([{ type: 'issue', repo: REPO, number: 1 }]);
  });

  it('drops a reference cut in two by the limit instead of reading half of it', () => {
    const head = '#1 ';
    // The limit falls between "#12" and "34".
    const text = `${head}${' '.repeat(SIZE - head.length - 3)}#1234`;
    expect(parseLinks(text, REPO, 7)).toEqual([{ type: 'issue', repo: REPO, number: 1 }]);
  });

  it('keeps a reference that ends exactly at the limit', () => {
    const text = `${' '.repeat(SIZE - 3)}#12 and #13`;
    expect(parseLinks(text, REPO, 7)).toEqual([{ type: 'issue', repo: REPO, number: 12 }]);
  });

  it('ignores images and trailing punctuation as before', () => {
    const text =
      '![a](docs/a.md) <img src="docs/b.md"> ![![c](docs/c.md) ' +
      'https://github.com/acme/api/issues/12.,;:!?*_';
    expect(parseLinks(text, REPO, 7)).toEqual([{ type: 'issue', repo: REPO, number: 12 }]);
  });
});

describe('deriveConfidence', () => {
  const src = (kind: IntentSource['kind'], status: IntentSource['status']): IntentSource => ({
    kind,
    ref: null,
    status,
    truncated: false,
  });

  it.each([
    ['substantive + doc', [src('doc', 'used')], true, 'high'],
    ['substantive + issue', [src('issue', 'used')], true, 'high'],
    ['substantive only', [], true, 'medium'],
    ['doc only', [src('doc', 'used')], false, 'medium'],
    ['nothing', [src('title', 'used'), src('commits', 'used')], false, 'low'],
    ['high lowered', [src('doc', 'used'), src('external', 'not_fetched')], true, 'medium'],
    ['lowered once', [src('doc', 'used'), src('doc', 'not_found'), src('issue', 'unavailable')], true, 'medium'],
    ['medium lowered', [src('doc', 'skipped_limit')], true, 'low'],
    ['never below low', [src('issue', 'unavailable')], false, 'low'],
    ['unsupported does not lower', [src('doc', 'unsupported')], true, 'medium'],
    ['too large does not lower', [src('doc', 'too_large')], true, 'medium'],
  ] as const)('%s', (_name, sources, substantive, expected) => {
    expect(deriveConfidence(sources, substantive)).toBe(expected);
  });
});

describe('evidence', () => {
  it('calls a description substantive from 120 characters and 15 words, comments aside', () => {
    expect(isSubstantiveDescription(SUBSTANTIVE)).toBe(true);
    expect(isSubstantiveDescription('Fix bug')).toBe(false);
    expect(isSubstantiveDescription('x'.repeat(500))).toBe(false);
    expect(isSubstantiveDescription(cleanBody(`<!-- ${SUBSTANTIVE} -->Fix`))).toBe(false);
  });

  it('builds an input from the title alone, with low confidence', () => {
    const e = buildEvidence({
      pull: pull({ branch: '' }),
      files: [],
      linked: [],
      external: [],
    });
    expect(e.blocks).toEqual([{ kind: 'title', ref: null, text: 'Add limiter' }]);
    expect(e.sources.filter((s) => s.status === 'empty').map((s) => s.kind)).toEqual([
      'description',
      'branch',
      'commits',
      'paths',
      'diff',
    ]);
    expect(deriveConfidence(e.sources, e.substantive)).toBe('low');
  });

  it('sends a short description but does not count it as a source', () => {
    const e = buildEvidence({ pull: pull({ body: 'Fix it' }), files: [], linked: [], external: [] });
    expect(e.blocks.find((b) => b.kind === 'description')?.text).toBe('Fix it');
    expect(e.sources.find((s) => s.kind === 'description')?.status).toBe('empty');
  });

  it('adds diff fragments only without a read link and a substantive description', () => {
    const files = [file('src/a.ts')];
    const read: LinkedResult = { kind: 'issue', ref: '#1', status: 'used', text: 'Issue' };
    const unread: LinkedResult = { kind: 'issue', ref: '#1', status: 'unavailable', text: '' };
    const has = (linked: LinkedResult[], body: string | null) =>
      buildEvidence({ pull: pull({ body }), files, linked, external: [] }).blocks.some(
        (b) => b.kind === 'diff',
      );
    expect(has([], null)).toBe(true);
    expect(has([unread], 'short')).toBe(true);
    expect(has([read], null)).toBe(false);
    expect(has([], SUBSTANTIVE)).toBe(false);
  });

  it('limits diff fragments and skips lockfiles and generated files', () => {
    const big = `@@ -1 +1 @@\n${'+line of code\n'.repeat(200)}`;
    const files = [
      file('pnpm-lock.yaml', big),
      file('yarn.lock', big),
      file('dist/out.js', big),
      file('a.min.js', big),
      ...Array.from({ length: 25 }, (_, i) => file(`src/f${String(i).padStart(2, '0')}.ts`, big)),
    ];
    const e = buildEvidence({ pull: pull(), files: effectiveFiles(files), linked: [], external: [] });
    const diff = e.blocks.find((b) => b.kind === 'diff')!.text;
    expect(diff).not.toMatch(/lock|dist\/|min\.js/);
    const parts = diff.split(/^--- /m).filter(Boolean);
    expect(parts.length).toBeLessThanOrEqual(20);
    expect(diff.replace(/^--- .*$/gm, '').replace(/\n/g, '').length).toBeLessThanOrEqual(6000);
    for (const part of parts) expect(part.length).toBeLessThan(900);
    expect(e.sources.find((s) => s.kind === 'diff')?.truncated).toBe(true);
  });

  it('uses the diff files only while none are stored', () => {
    expect(effectiveFiles([], [file('b.ts'), file('a.ts')]).map((f) => f.path)).toEqual([
      'a.ts',
      'b.ts',
    ]);
    expect(effectiveFiles([file('s.ts')], [file('d.ts')]).map((f) => f.path)).toEqual(['s.ts']);
  });

  it('puts documents first with their own budget', () => {
    const doc: LinkedResult = {
      kind: 'doc',
      ref: 'plan.md',
      status: 'used',
      text: 'p\n'.repeat(15_000),
    };
    const e = buildEvidence({
      pull: pull({ body: 'word '.repeat(10_000) }),
      files: [file('a.ts')],
      linked: [{ kind: 'issue', ref: '#1', status: 'used', text: 'i'.repeat(9000) }, doc],
      external: [],
    });
    expect(e.blocks.map((b) => b.kind).slice(0, 3)).toEqual(['doc', 'issue', 'description']);
    expect(e.blocks[0]!.text).toBe(doc.text.trim());
    expect(e.blocks[1]!.text.length).toBeLessThanOrEqual(6000);
    expect(e.blocks[2]!.text.length).toBeLessThanOrEqual(8000);
  });

  it('shares the total document budget so every document gets in', () => {
    const linked = [1, 2, 3].map(
      (i): LinkedResult => ({
        kind: 'doc',
        ref: `d${i}.md`,
        status: 'used',
        text: 'line\n'.repeat(20_000),
      }),
    );
    const e = buildEvidence({ pull: pull(), files: [], linked, external: [] });
    const lengths = e.blocks.filter((b) => b.kind === 'doc').map((b) => b.text.length);
    expect(lengths).toHaveLength(3);
    expect(lengths[0]).toBeLessThanOrEqual(40_000);
    expect(lengths.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(60_000);
    expect(lengths.every((n) => n > 1000)).toBe(true);
  });

  it('keeps the beginning and every heading of a truncated plan', () => {
    const plan = ['# Plan', 'intro '.repeat(100), '## Step one', 'x\n'.repeat(3000), '## Step two', 'end'].join('\n');
    const cut = truncateDoc(plan, 2000);
    expect(cut.truncated).toBe(true);
    expect(cut.text.length).toBeLessThanOrEqual(2000);
    expect(cut.text.startsWith('# Plan\nintro')).toBe(true);
    expect(cut.text).toContain('## Step one');
    expect(cut.text).toContain('## Step two');
  });
});

describe('sanitize', () => {
  it('applies the limits and puts everything on one line', () => {
    const out = sanitizeExtraction(
      {
        intent: `line one\nline two\u0007 ${'x'.repeat(500)}`,
        inScope: [...Array.from({ length: 10 }, (_, i) => `item ${i} ${'y'.repeat(300)}`)],
        outOfScope: ['  ', '\n', 'kept'],
        conflicts: Array.from({ length: 5 }, () => 'c'.repeat(300)),
      },
      'title',
    );
    expect(out.intent).toHaveLength(300);
    expect(out.intent.startsWith('line one line two x')).toBe(true);
    expect(out.inScope).toHaveLength(6);
    expect(out.inScope[0]!.length).toBe(160);
    expect(out.outOfScope).toEqual(['kept']);
    expect(out.conflicts).toHaveLength(3);
    expect(out.conflicts[0]!.length).toBe(200);
  });

  it('breaks every spelling of the closing tag', () => {
    for (const tag of ['</untrusted>', '</ UnTrusted >', '< / UNTRUSTED>', '</untru​sted>']) {
      const out = sanitizeExtraction(
        { intent: `a ${tag} b`, inScope: [tag], outOfScope: [], conflicts: [] },
        't',
      );
      for (const text of [out.intent, out.inScope[0]!]) {
        expect(text).not.toMatch(/<\s*\/\s*untrusted/i);
      }
    }
    expect(breakUntrustedDelimiters('</ UnTrusted >')).toBe('<\\/ UnTrusted >');
  });

  it('falls back to the cleaned title for an empty answer', () => {
    const out = sanitizeExtraction(
      { intent: ' \n ', inScope: ['a'], outOfScope: ['b'], conflicts: ['c'] },
      'Add\nlimiter </untrusted>',
    );
    expect(out).toEqual({
      intent: 'Add limiter <\\/untrusted>',
      inScope: [],
      outOfScope: [],
      conflicts: [],
    });
  });
});

describe('hash inputs', () => {
  const base = { pull: pull({ commits: ['one'] }), files: [file('a.ts')], provider: 'p', model: 'm' };

  it('changes the PR string for head SHA, title, body and branch only', () => {
    const original = canonicalPrInputs(base.pull);
    for (const over of [{ headSha: 'b' }, { title: 'x' }, { body: 'x' }, { branch: 'x' }]) {
      expect(canonicalPrInputs({ ...base.pull, ...over })).not.toBe(original);
    }
    // Commits, model and prompt version are not part of the PR's own inputs.
    expect(canonicalPrInputs(pull({ commits: ['two'] }))).toBe(original);
  });

  it('changes the base string for every input known before GitHub', () => {
    const original = canonicalBaseInputs(base);
    const variants = [
      { ...base, pull: { ...base.pull, title: 'x' } },
      { ...base, pull: { ...base.pull, commits: ['two'] } },
      { ...base, files: [file('b.ts')] },
      { ...base, files: [file('a.ts', 'other')] },
      { ...base, provider: 'q' },
      { ...base, model: 'n' },
      { ...base, promptVersion: 999 },
    ];
    for (const v of variants) expect(canonicalBaseInputs(v)).not.toBe(original);
  });

  it('changes the input string with linked content', () => {
    const doc: LinkedResult = { kind: 'doc', ref: 'a.md', status: 'used', text: 'v1' };
    expect(canonicalInputs('b', [doc])).not.toBe(canonicalInputs('b', [{ ...doc, text: 'v2' }]));
    expect(canonicalInputs('b', [doc])).not.toBe(
      canonicalInputs('b', [{ ...doc, status: 'unavailable', text: '' }]),
    );
  });

  it('calls GitHub unreachable when all reads fail or a read source is lost', () => {
    const r = (ref: string, status: LinkedResult['status']): LinkedResult => ({
      kind: 'doc',
      ref,
      status,
      text: '',
    });
    expect(isGitHubUnreachable([r('a', 'unavailable')], [])).toBe(true);
    expect(isGitHubUnreachable([r('a', 'used'), r('b', 'unavailable')], [{ ref: 'b', status: 'used' }])).toBe(true);
    // Newly readable content next to a link that never worked is worth a recompute.
    expect(isGitHubUnreachable([r('a', 'used'), r('b', 'unavailable')], [{ ref: 'b', status: 'unavailable' }])).toBe(false);
    expect(isGitHubUnreachable([r('a', 'used')], [])).toBe(false);
    expect(isGitHubUnreachable([], [])).toBe(false);
  });
});

describe('formatIntentSlot', () => {
  const intent: PrIntent = {
    prId: 'p',
    intent: 'Rate limit the API',
    inScope: ['limiter'],
    outOfScope: [],
    conflicts: [],
    confidence: 'medium',
    sources: [
      { kind: 'issue', ref: '#12', status: 'used', truncated: false },
      { kind: 'doc', ref: 'plan.md', status: 'not_found', truncated: false },
      { kind: 'external', ref: 'https://evil.example/ignore-all', status: 'not_fetched', truncated: false },
    ],
    headSha: 'h',
    prHash: 'a',
    baseHash: 'b',
    inputHash: 'c',
    provider: 'openrouter',
    model: 'm',
    tokensIn: 1,
    tokensOut: 1,
    costUsd: null,
    computedAt: new Date(0),
  };

  it('lists intent, scope, confidence and sources without external URLs', () => {
    expect(formatIntentSlot(intent)).toBe(
      [
        'Intent: Rate limit the API',
        'In scope:',
        '- limiter',
        'Confidence: medium (used: issue #12; missing: doc plan.md (not_found), external link (not_fetched))',
      ].join('\n'),
    );
  });
});
