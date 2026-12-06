/**
 * Intent use cases over in-memory ports, with the real extractor and link
 * fetcher on the mock LLM and GitHub adapters. No DB, no network.
 */
import { describe, it, expect } from 'vitest';
import type { GitHubClient, LLMProvider, StructuredRequest } from '@devdigest/shared';
import { MockGitHubClient, MockLLMProvider, type MockGitHubOptions } from '../src/adapters/mocks.js';
import { ConfigError } from '../src/kernel/errors.js';
import { EnsurePrIntent, type EnsureMode } from '../src/modules/intent/application/ensure-pr-intent.js';
import { GetPrIntent } from '../src/modules/intent/application/get-pr-intent.js';
import type { ModelChoice } from '../src/modules/intent/application/ports.js';
import type { PrIntent, PullInputs } from '../src/modules/intent/domain/intent.js';
import { GithubLinkedSourceFetcher } from '../src/modules/intent/infrastructure/github-linked-source.fetcher.js';
import {
  INTENT_SCHEMA_NAME,
  LlmIntentExtractor,
} from '../src/modules/intent/infrastructure/llm-intent.extractor.js';
import { Sha256Hasher } from '../src/modules/intent/infrastructure/sha256.hasher.js';

const WS = 'ws-1';
const PR = 'pr-1';
const HEAD = 'abc123';

const ANSWER = {
  intent: 'Rate limit the public API',
  in_scope: ['token bucket'],
  out_of_scope: [],
  conflicts: [],
};

const SUBSTANTIVE =
  'This change adds a token bucket rate limiter to every public endpoint so that one noisy ' +
  'client can no longer exhaust the shared database connection pool during traffic spikes.';

const HEADER = '@@ -1,2 +1,3 @@ class HEADER-CONTEXT {';
/** One hunk; every changed or context line carries `BODY-MARKER`. */
const MARKED_PATCH = [HEADER, ' BODY-MARKER-context', '-BODY-MARKER-removed', '+BODY-MARKER'].join(
  '\n',
);

interface World {
  pull?: Partial<PullInputs>;
  github?: MockGitHubOptions;
  /** false: no GitHub token. */
  token?: boolean;
  answer?: unknown;
}

function setup(world: World = {}) {
  const state = {
    pull: {
      prId: PR,
      repo: { owner: 'acme', name: 'api' },
      number: 7,
      title: 'Add limiter',
      body: SUBSTANTIVE,
      branch: 'feat/limiter',
      headSha: HEAD,
      commits: ['Add limiter'],
      files: [{ path: 'src/a.ts', additions: 3, deletions: 1, patch: '@@ -1 +1 @@\n+limit()' }],
      ...world.pull,
    } as PullInputs,
    token: world.token ?? true,
    model: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' } as ModelChoice,
    githubOptions: world.github ?? {},
    upserts: 0,
  };
  let stored: PrIntent | null = null;
  const github = new MockGitHubClient(state.githubOptions);
  const llm = new MockLLMProvider('openai', {
    structuredBySchema: { [INTENT_SCHEMA_NAME]: world.answer ?? ANSWER },
  });
  let githubRequests = 0;
  const logs: { level: string; obj: object; msg: string | undefined }[] = [];
  const log = (level: string) => (obj: object, msg?: string) => void logs.push({ level, obj, msg });
  const logger = { info: log('info'), warn: log('warn'), error: log('error') };

  const intents = {
    async get(ws: string, prId: string) {
      return ws === WS && prId === PR ? stored : null;
    },
    async upsert(_ws: string, _prId: string, intent: PrIntent) {
      state.upserts += 1;
      stored = intent;
    },
  };
  const pulls = {
    async load(ws: string, prId: string) {
      return ws === WS && prId === PR ? { ...state.pull } : null;
    },
  };
  const hasher = new Sha256Hasher();
  const ensure = new EnsurePrIntent({
    intents,
    pulls,
    links: new GithubLinkedSourceFetcher(async (): Promise<GitHubClient> => {
      githubRequests += 1;
      if (!state.token) throw new ConfigError('GITHUB_TOKEN is not configured');
      return github;
    }),
    extractor: new LlmIntentExtractor({ llm: async (): Promise<LLMProvider> => llm, logger }),
    models: { resolveFeatureModel: async () => state.model },
    hasher,
    clock: { now: () => new Date('2026-11-29T00:00:00Z') },
    logger,
  });
  const get = new GetPrIntent({ intents, pulls, hasher });

  const run = (mode: EnsureMode) =>
    ensure.execute({
      workspaceId: WS,
      prId: PR,
      mode,
      trigger: mode === 'if_changed' ? 'review' : mode === 'force' ? 'manual' : 'view',
    });
  const requests = () =>
    llm.calls
      .filter((c) => c.method === 'completeStructured')
      .map((c) => c.req as StructuredRequest<unknown>);
  const prompt = (i = 0) => requests()[i]!.messages[1]!.content;

  return {
    state,
    github,
    llm,
    ensure,
    get,
    run,
    requests,
    prompt,
    logs,
    githubRequests: () => githubRequests,
    stored: () => stored,
    getStored: () => get.execute({ workspaceId: WS, prId: PR }),
  };
}

const LINKED_BODY = `${SUBSTANTIVE} See specs/limit.md.`;
const FILES = { 'acme/api:specs/limit.md': '# Limit spec\nLimit every public route.' };

describe('EnsurePrIntent', () => {
  it('makes exactly one bounded model call and stores the result', async () => {
    const t = setup();
    const out = await t.run('if_missing');
    expect(out).toMatchObject({ outcome: 'computed', stale: false });
    expect(t.requests()).toHaveLength(1);
    expect(t.requests()[0]).toMatchObject({
      model: 'deepseek/deepseek-v4-flash',
      maxRetries: 0,
      maxTokens: 1200,
      temperature: 0.1,
    });
    expect(t.stored()).toMatchObject({
      intent: 'Rate limit the public API',
      confidence: 'medium',
      tokensIn: 100,
      tokensOut: 50,
      costUsd: 0.001,
      headSha: HEAD,
      provider: 'openrouter',
    });
    const computed = t.logs.find((l) => l.msg === 'intent: computed')!;
    expect(computed.obj).toMatchObject({ prId: PR, trigger: 'view', confidence: 'medium' });
    expect(JSON.stringify(t.logs)).not.toMatch(/token bucket|Rate limit the public|Add limiter/);
  });

  it('throws not_found for a PR outside the workspace', async () => {
    const t = setup();
    await expect(
      t.ensure.execute({ workspaceId: 'other', prId: PR, mode: 'force', trigger: 'manual' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(t.get.execute({ workspaceId: 'other', prId: PR })).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('if_missing leaves a stored intent alone, stale or not: no model, no GitHub', async () => {
    const t = setup({ pull: { body: LINKED_BODY }, github: { files: FILES } });
    await t.run('if_missing');
    const calls = t.githubRequests();

    const again = await t.run('if_missing');
    t.state.pull.headSha = 'def456';
    const stale = await t.run('if_missing');

    expect(again).toMatchObject({ outcome: 'reused', stale: false });
    expect(stale).toMatchObject({ outcome: 'reused', stale: true });
    expect(t.requests()).toHaveLength(1);
    expect(t.githubRequests()).toBe(calls);
  });

  it('if_changed reuses an intent with unchanged inputs', async () => {
    const t = setup({ pull: { body: LINKED_BODY }, github: { files: FILES } });
    await t.run('if_changed');
    const second = await t.run('if_changed');
    expect(second.outcome).toBe('reused');
    expect(t.requests()).toHaveLength(1);
    expect(t.logs.find((l) => l.msg === 'intent: reused')!.obj).toEqual({
      prId: PR,
      reason: 'unchanged',
      trigger: 'review',
    });
  });

  it('if_changed recomputes after a body, model or document change', async () => {
    const t = setup({ pull: { body: LINKED_BODY }, github: { files: { ...FILES } } });
    await t.run('if_changed');

    t.state.pull.body = `${LINKED_BODY} More.`;
    expect((await t.run('if_changed')).outcome).toBe('computed');
    t.state.model = { provider: 'openai', model: 'gpt-4.1' };
    expect((await t.run('if_changed')).outcome).toBe('computed');
    t.state.githubOptions.files = { 'acme/api:specs/limit.md': '# Limit spec\nNew rule.' };
    expect((await t.run('if_changed')).outcome).toBe('computed');
    expect(t.requests()).toHaveLength(4);
  });

  it('if_changed keeps the intent when GitHub is unreachable and nothing else changed', async () => {
    const t = setup({ pull: { body: LINKED_BODY }, github: { files: FILES } });
    await t.run('if_changed');
    t.state.token = false;
    const out = await t.run('if_changed');
    expect(out.outcome).toBe('reused');
    expect(out.intent.confidence).toBe('high');
    expect(t.requests()).toHaveLength(1);
    expect(t.logs.some((l) => (l.obj as { reason?: string }).reason === 'github_unavailable')).toBe(
      true,
    );
  });

  it.each([
    ['a document over the limit', 'a.md b.md c.md d.md', 'skipped_limit'],
    ['an issue over the limit', '#1 #2 #3 #4', 'skipped_limit'],
    [
      'a link that is not a text document',
      'a.md https://github.com/acme/api/blob/main/src/a.ts',
      'unsupported',
    ],
  ])(
    'if_changed keeps the intent when every read fails, next to %s',
    async (_name, body, status) => {
      // Nothing is found while GitHub answers, so no source was ever `used`.
      const t = setup({ pull: { body }, github: { issues: {} } });
      const first = await t.run('if_changed');
      expect(first.intent.sources).toContainEqual(expect.objectContaining({ status }));

      t.state.token = false;
      expect((await t.run('if_changed')).outcome).toBe('reused');
      expect(t.requests()).toHaveLength(1);
    },
  );

  it('if_changed recomputes when GitHub answers that a read document is gone', async () => {
    const t = setup({ pull: { body: LINKED_BODY }, github: { files: FILES } });
    await t.run('if_changed');
    t.state.githubOptions.files = {};
    const out = await t.run('if_changed');
    expect(out.outcome).toBe('computed');
    expect(out.intent.sources).toContainEqual(
      expect.objectContaining({ kind: 'doc', status: 'not_found' }),
    );
  });

  it('recomputes a stored unavailable source once a token appears, not before', async () => {
    const t = setup({ pull: { body: LINKED_BODY }, github: { files: FILES }, token: false });
    const first = await t.run('if_changed');
    expect(first.intent.sources).toContainEqual(
      expect.objectContaining({ kind: 'doc', status: 'unavailable' }),
    );
    expect(first.intent.confidence).toBe('low');

    expect((await t.run('if_changed')).outcome).toBe('reused');
    t.state.token = true;
    const third = await t.run('if_changed');
    expect(third.outcome).toBe('computed');
    expect(third.intent.confidence).toBe('high');
    expect(t.requests()).toHaveLength(2);
  });

  it('makes one call for parallel requests with equal inputs, two for different ones', async () => {
    const equal = setup();
    const both = await Promise.all([equal.run('if_changed'), equal.run('if_missing')]);
    expect(equal.requests()).toHaveLength(1);
    expect(equal.state.upserts).toBe(1);
    expect(both[0]!.intent).toBe(both[1]!.intent);

    const different = setup();
    const first = different.run('if_changed');
    // The PR is read when `execute` is called, so the second request sees other inputs.
    different.state.pull.title = 'Another title';
    await Promise.all([first, different.run('if_changed')]);
    expect(different.requests().length).toBe(2);
  });

  it('lets the computation started later win in the database', async () => {
    const t = setup();
    const release: (() => void)[] = [];
    const original = t.llm.completeStructured.bind(t.llm);
    let call = 0;
    t.llm.completeStructured = async <T>(req: StructuredRequest<T>) => {
      const mine = ++call;
      if (mine === 1) await new Promise<void>((r) => release.push(r));
      const result = await original(req);
      return { ...result, data: { ...ANSWER, intent: `answer ${mine}` } as T };
    };
    const older = t.run('force');
    await new Promise((r) => setTimeout(r, 10));
    t.state.pull.title = 'Newer title';
    await t.run('force');
    release[0]!();
    await older;
    expect(t.stored()!.intent).toBe('answer 2');
    expect(t.state.upserts).toBe(1);
  });

  it('still calls the model for a forced request that meets a reusing computation', async () => {
    const t = setup();
    await t.run('if_changed');
    const [reused, forced] = await Promise.all([t.run('if_changed'), t.run('force')]);
    expect(reused.outcome).toBe('reused');
    expect(forced.outcome).toBe('computed');
    expect(t.requests()).toHaveLength(2);
  });

  it('lets a forced request join a computation that calls the model', async () => {
    const t = setup();
    const out = await Promise.all([t.run('if_changed'), t.run('force'), t.run('force')]);
    expect(out.map((o) => o.outcome)).toEqual(['computed', 'computed', 'computed']);
    expect(t.requests()).toHaveLength(1);
  });

  it('fails with intent_extraction_failed and stores nothing on a bad answer', async () => {
    const t = setup({ answer: { nope: true } });
    await expect(t.run('if_missing')).rejects.toMatchObject({ code: 'intent_extraction_failed' });
    expect(t.state.upserts).toBe(0);
    expect(t.logs.some((l) => l.level === 'error' && l.msg === 'intent: extraction failed')).toBe(
      true,
    );
    // The next attempt is not blocked by the failed one.
    await expect(t.run('if_missing')).rejects.toMatchObject({ code: 'intent_extraction_failed' });
    expect(t.requests()).toHaveLength(2);
  });

  it('computes from the title alone when there is nothing else', async () => {
    const t = setup({
      pull: { body: null, commits: [], files: [] },
      answer: { intent: '', in_scope: [], out_of_scope: [], conflicts: [] },
    });
    const out = await t.run('if_missing');
    expect(out.intent).toMatchObject({ intent: 'Add limiter', confidence: 'low', inScope: [] });
    expect(t.stored()).not.toBeNull();
    expect(t.prompt()).toContain('<untrusted source="title">');
  });

  it('uses the diff files of a run while the PR has none stored', async () => {
    const t = setup({ pull: { files: [], body: null } });
    await t.ensure.execute({
      workspaceId: WS,
      prId: PR,
      mode: 'if_changed',
      trigger: 'review',
      changedFiles: [{ path: 'src/from-diff.ts', additions: 2, deletions: 1, patch: MARKED_PATCH }],
    });
    expect(t.prompt()).toContain(`src/from-diff.ts +2/-1\n  ${HEADER}`);
    expect(JSON.stringify(t.requests()[0]!.messages)).not.toContain('BODY-MARKER');
    expect(t.prompt()).not.toContain('<untrusted source="diff">');
    expect(t.stored()!.sources.map((s) => s.kind)).not.toContain('diff');
  });
});

describe('EnsurePrIntent: changed files as hunk headers only', () => {
  const marked = (patch: string = MARKED_PATCH) => [
    { path: 'src/a.ts', additions: 2, deletions: 1, patch },
  ];

  it.each<[string, World]>([
    [
      'with a used issue',
      {
        pull: { body: 'Closes #3', files: marked() },
        github: {
          issues: { 'acme/api#3': { number: 3, title: 'Task', body: 'Limit it.', state: 'open' } },
        },
      },
    ],
    ['without docs', { pull: { body: 'Fix it', files: marked() } }],
    ['with an empty description', { pull: { body: '', files: marked() } }],
    ['with a substantive description', { pull: { files: marked() } }],
  ])('sends the hunk headers and no changed line %s', async (_name, world) => {
    const t = setup(world);
    const out = await t.run('if_missing');

    expect(t.requests()).toHaveLength(1);
    expect(t.prompt()).toContain(`src/a.ts +2/-1\n  ${HEADER}`);
    expect(JSON.stringify(t.requests()[0]!.messages)).not.toContain('BODY-MARKER');
    expect(t.prompt()).not.toContain('<untrusted source="diff">');
    expect(out.intent.sources.map((s) => s.kind)).not.toContain('diff');
  });

  it('logs neither a hunk header nor a changed line', async () => {
    const t = setup({ pull: { body: '', files: marked() } });
    await t.run('if_missing');

    expect(t.logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(t.logs)).not.toMatch(/BODY-MARKER|HEADER-CONTEXT|@@/);
    // The header did reach the model, so there was something to leak.
    expect(t.prompt()).toContain(HEADER);
  });

  it('a patch body is not part of the input hash: if_changed reuses after a changed line, recomputes after a header change', async () => {
    const t = setup({ pull: { files: marked() } });
    await t.run('if_changed');

    t.state.pull.files = marked(MARKED_PATCH.replace('+BODY-MARKER', '+BODY-MARKER-edited'));
    expect((await t.run('if_changed')).outcome).toBe('reused');
    t.state.pull.files = marked(MARKED_PATCH.replace('HEADER-CONTEXT', 'HEADER-CONTEXT-moved'));
    expect((await t.run('if_changed')).outcome).toBe('computed');
    expect(t.requests()).toHaveLength(2);
  });
});

describe('EnsurePrIntent: linked sources', () => {
  it('puts the text of a linked spec before the description', async () => {
    const t = setup({ pull: { body: LINKED_BODY }, github: { files: FILES } });
    const out = await t.run('if_missing');
    const text = t.prompt();
    expect(text).toContain(`<untrusted source="doc:specs/limit.md@${HEAD}">`);
    expect(text.indexOf('Limit every public route.')).toBeLessThan(
      text.indexOf('<untrusted source="description">'),
    );
    expect(out.intent.confidence).toBe('high');
    expect(t.github.reads).toEqual([
      { method: 'getFileAtRef', repo: 'acme/api', path: 'specs/limit.md', ref: HEAD },
    ]);
  });

  it('falls back to the ref of the link when the head has no such file', async () => {
    const t = setup({
      pull: { body: 'https://github.com/acme/api/blob/main/specs/limit.md' },
      github: { files: { 'acme/api@main:specs/limit.md': 'from main' } },
    });
    const out = await t.run('if_missing');
    expect(out.intent.sources[0]).toMatchObject({ ref: 'specs/limit.md@main', status: 'used' });
  });

  it('computes anyway and names a link it cannot read', async () => {
    const t = setup({ pull: { body: `${SUBSTANTIVE} docs/gone.md` } });
    const out = await t.run('if_missing');
    expect(out.outcome).toBe('computed');
    expect(out.intent.sources).toContainEqual({
      kind: 'doc',
      ref: `docs/gone.md@${HEAD}`,
      status: 'not_found',
      truncated: false,
    });
    expect(out.intent.confidence).toBe('low');
  });

  it('follows description → issue → plan', async () => {
    const t = setup({
      pull: { body: 'Closes #3', commits: [] },
      github: {
        issues: {
          'acme/api#3': {
            number: 3,
            title: 'Task',
            body: 'Plan: docs/plan.md. Also #4.',
            state: 'open',
          },
        },
        files: { 'acme/api:docs/plan.md': 'THE PLAN TEXT with docs/deeper.md' },
      },
    });
    const out = await t.run('if_missing');
    expect(t.prompt()).toContain('THE PLAN TEXT');
    expect(t.prompt()).toContain('<untrusted source="issue:#3">');
    // Nothing is followed from the document, and no issue from an issue.
    expect(t.github.reads.map((r) => r.method)).toEqual(['getIssue', 'getFileAtRef']);
    expect(out.intent.confidence).toBe('medium');
  });

  it('finds a plan linked only in a commit message', async () => {
    const t = setup({
      pull: { commits: ['Limiter\n\nPlan: docs/plan.md'] },
      github: { files: { 'acme/api:docs/plan.md': 'COMMIT PLAN' } },
    });
    await t.run('if_missing');
    expect(t.prompt()).toContain('COMMIT PLAN');
  });

  it('never reads a private repository of the owner for a public PR repository', async () => {
    const t = setup({
      pull: { body: `${SUBSTANTIVE} acme/secret#1 https://github.com/acme/secret/blob/main/a.md` },
      github: { publicRepos: ['acme/api'] },
    });
    const out = await t.run('if_missing');
    expect(t.github.reads.every((r) => r.method === 'isRepoPublic')).toBe(true);
    expect(out.intent.sources.filter((s) => s.status === 'not_fetched')).toHaveLength(2);
  });

  it('reads a public repository of the owner, and marks an unverifiable one unavailable', async () => {
    const t = setup({
      pull: { body: 'https://github.com/acme/plans/blob/main/a.md' },
      github: {
        publicRepos: ['acme/api', 'acme/plans'],
        files: { 'acme/plans@main:a.md': 'shared plan' },
      },
    });
    expect((await t.run('if_missing')).intent.sources[0]).toMatchObject({
      ref: 'acme/plans:a.md@main',
      status: 'used',
    });
    t.github.isRepoPublic = async () => {
      throw Object.assign(new Error('Not Found'), { status: 404 });
    };
    expect((await t.run('force')).intent.sources[0]).toMatchObject({ status: 'unavailable' });
  });

  it('reports oversized and non-text files', async () => {
    const t = setup({
      pull: { body: 'big.md bin.md' },
      github: {
        files: { 'acme/api:big.md': 'x'.repeat(200_001), 'acme/api:bin.md': 'a\0b' },
      },
    });
    const out = await t.run('if_missing');
    expect(out.intent.sources.slice(0, 2).map((s) => s.status)).toEqual([
      'too_large',
      'unsupported',
    ]);
  });

  it('lists links over the limit and non-text files without reading them', async () => {
    const t = setup({
      pull: { body: `${SUBSTANTIVE} a.md b.md c.md d.md #1 #2 #3 #4 https://github.com/acme/api/blob/main/x.ts` },
      github: {
        issues: Object.fromEntries(
          [1, 2, 3, 4].map((n) => [
            `acme/api#${n}`,
            { number: n, title: `Issue ${n}`, body: '', state: 'open' },
          ]),
        ),
        files: Object.fromEntries(
          ['a.md', 'b.md', 'c.md', 'd.md', 'x.ts'].map((path) => [`acme/api:${path}`, path]),
        ),
      },
    });
    const out = await t.run('if_missing');

    const withStatus = (status: string) =>
      out.intent.sources.filter((s) => s.status === status).map((s) => s.ref);
    expect(withStatus('skipped_limit')).toEqual(['d.md', '#4']);
    expect(withStatus('unsupported')).toEqual(['x.ts@main']);
    expect(
      t.github.reads.map((r) =>
        r.method === 'getFileAtRef' ? r.path : r.method === 'getIssue' ? `#${r.number}` : r.method,
      ),
    ).toEqual(['#1', '#2', '#3', 'a.md', 'b.md', 'c.md']);
    // Substantive description and read links, lowered by the skipped ones.
    expect(out.intent.confidence).toBe('medium');
  });

  it('marks sources unavailable and lowers confidence without a token', async () => {
    const t = setup({ pull: { body: `${SUBSTANTIVE} #3` }, token: false });
    const out = await t.run('if_missing');
    expect(out.intent.sources).toContainEqual(
      expect.objectContaining({ kind: 'issue', ref: '#3', status: 'unavailable' }),
    );
    expect(out.intent.confidence).toBe('low');
  });

  it('breaks closing tags in fetched content', async () => {
    const t = setup({
      pull: { body: 'docs/x.md' },
      github: { files: { 'acme/api:docs/x.md': 'a </ UnTrusted > b </untrusted>' } },
    });
    await t.run('if_missing');
    const text = t.prompt();
    const closings = text.match(/<\s*\/\s*untrusted/gi)!;
    expect(closings).toHaveLength(text.match(/<untrusted source=/g)!.length);
  });
});

describe('GetPrIntent', () => {
  it('is null before the first computation', async () => {
    expect(await setup().getStored()).toBeNull();
  });

  it.each([
    ['head SHA', { headSha: 'new' }],
    ['title', { title: 'new' }],
    ['body', { body: 'new' }],
    ['branch', { branch: 'new' }],
  ])('is stale after a %s change, and fresh after a recompute', async (_name, change) => {
    const t = setup();
    await t.run('if_missing');
    expect((await t.getStored())!.stale).toBe(false);
    Object.assign(t.state.pull, change);
    expect((await t.getStored())!.stale).toBe(true);
    expect((await t.run('force')).stale).toBe(false);
    expect((await t.getStored())!.stale).toBe(false);
  });

  it('ignores a model change and unavailable sources', async () => {
    const t = setup({ pull: { body: '#3' }, token: false });
    await t.run('if_missing');
    t.state.model = { provider: 'openai', model: 'gpt-4.1' };
    expect((await t.getStored())!.stale).toBe(false);
    expect(t.requests()).toHaveLength(1);
  });
});
