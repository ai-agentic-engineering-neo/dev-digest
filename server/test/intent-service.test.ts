import { describe, it, expect } from 'vitest';
import type { PrIntentRecord, Repo } from '@devdigest/shared';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { IntentService } from '../src/modules/intent/service.js';
import type {
  IntentPull,
  IntentStore,
  NewIntentRecord,
} from '../src/modules/intent/ports.js';
import { NotConfiguredError, NotFoundError } from '../src/platform/errors.js';

const repo: Repo = {
  id: 'repo1',
  workspace_id: 'ws',
  owner: 'acme',
  name: 'widgets',
  full_name: 'acme/widgets',
  default_branch: 'main',
  clone_path: '/clones/acme-widgets',
  last_polled_at: null,
  created_by: null,
};

const LONG_BODY = 'This change adds a rate limiter to the public API so abusive clients cannot overload it. '.repeat(2);

function makePull(over: Partial<IntentPull> = {}): IntentPull {
  return {
    id: 'pr1',
    repoId: 'repo1',
    number: 7,
    title: 'Add limiter',
    body: LONG_BODY,
    branch: 'feat/limit',
    headSha: 'sha1',
    updatedAt: null,
    ...over,
  };
}

class MemoryStore implements IntentStore {
  rows = new Map<string, PrIntentRecord>();
  clock = new Date('2026-01-01T00:00:00Z');
  async get(prId: string) {
    return this.rows.get(prId);
  }
  async save(r: NewIntentRecord): Promise<PrIntentRecord> {
    const prev = this.rows.get(r.prId);
    const rec: PrIntentRecord = {
      pr_id: r.prId,
      intent: r.intent,
      in_scope: r.inScope,
      out_of_scope: r.outOfScope,
      status: r.status,
      change_type: r.changeType,
      confidence: r.confidence,
      sources: r.sources,
      input_hash: r.inputHash,
      head_sha: r.headSha,
      provider: r.provider,
      model: r.model,
      tokens_in: r.tokensIn,
      tokens_out: r.tokensOut,
      cost_usd: r.costUsd,
      total_cost_usd: (prev?.total_cost_usd ?? 0) + (r.costUsd ?? 0),
      error: r.error,
      risk_areas: r.riskAreas,
      created_at: this.clock.toISOString(),
    };
    this.rows.set(r.prId, rec);
    return rec;
  }
}

const CLASSIFICATION = {
  intent: 'Rate limit the public API.',
  in_scope: ['limiter'],
  out_of_scope: ['auth'],
  change_type: 'feature',
  unclear: false,
  risk_areas: [
    { kind: 'performance', label: 'Hot path limiter', paths: ['src/a.ts (+3/-1)'] },
    { kind: 'security', label: 'Unknown file', paths: ['src/ghost.ts'] },
  ],
};

function setup(opts: {
  pull?: IntentPull;
  github?: MockGitHubClient | 'none';
  llm?: MockLLMProvider;
  files?: { path: string; additions: number; deletions: number }[];
  model?: { provider: 'openrouter'; model: string };
} = {}) {
  let pull = opts.pull ?? makePull();
  const store = new MemoryStore();
  const llm = opts.llm ?? new MockLLMProvider('openai', { structuredBySchema: { IntentClassification: CLASSIFICATION } });
  const github = opts.github ?? new MockGitHubClient();
  const cloneReads: string[] = [];
  let commits = [{ sha: 'c1', message: 'add limiter', author: 'a', committed_at: null as string | null }];
  let model = opts.model ?? { provider: 'openrouter' as const, model: 'openai/gpt-4.1-mini' };
  const service = new IntentService({
    store,
    pulls: {
      getById: async (_ws, id) => (id === pull.id ? pull : undefined),
      filesAndCommits: async () => ({
        files: (opts.files ?? [{ path: 'src/a.ts', additions: 3, deletions: 1 }]).map((f) => ({ ...f, patch: null })),
        commits,
      }),
    },
    repos: { getById: async () => repo },
    github: async () => {
      if (github === 'none') throw new NotConfiguredError('no token');
      return github;
    },
    readClone: async (_root, rel) => {
      cloneReads.push(rel);
      return rel === 'docs/plans/x.md' ? '# plan from clone' : null;
    },
    llm: async () => llm,
    model: async () => model,
    now: () => store.clock,
  });
  return {
    service,
    store,
    llm,
    github,
    cloneReads,
    setPull: (p: IntentPull) => (pull = p),
    setCommits: (c: typeof commits) => (commits = c),
    setModel: (m: typeof model) => (model = m),
    llmCalls: () => llm.calls.filter((c) => c.method === 'completeStructured').length,
  };
}


const sentPrompt = (t: ReturnType<typeof setup>, n = 0) =>
  (t.llm.calls[n]!.req as { messages: { content: string }[] }).messages[1]!.content;

describe('IntentService.forReview', () => {
  it('classifies once with the Settings model, clamps risk areas to changed paths, and reuses the record', async () => {
    const t = setup();
    const first = await t.service.forReview('ws', 'pr1');
    expect(first.cached).toBe(false);
    expect(first.record).toMatchObject({ status: 'ready', confidence: 'inferred', change_type: 'feature' });
    // only the risk area that cites a changed path survives, with the stat suffix stripped
    expect(first.record!.risk_areas).toEqual([{ kind: 'performance', label: 'Hot path limiter', paths: ['src/a.ts'] }]);
    const call = t.llm.calls[0]!.req as { model: string; timeoutMs: number };
    expect(call.model).toBe('openai/gpt-4.1-mini');
    expect(call.timeoutMs).toBe(30000);
    expect((await t.service.forReview('ws', 'pr1')).cached).toBe(true);
    expect(t.llmCalls()).toBe(1);
  });

  it('makes exactly one new call when the title, body, linked doc, commit list or model changes', async () => {
    const files: Record<string, string> = { 'sha1:docs/plans/x.md': '# The plan' };
    const cases: [string, (t: ReturnType<typeof setup>) => void][] = [
      ['title', (t) => t.setPull(makePull({ body: 'Plan: [x](docs/plans/x.md)', title: 'New title' }))],
      ['body', (t) => t.setPull(makePull({ body: 'Plan: [x](docs/plans/x.md) More.' }))],
      ['linked doc', () => void (files['sha1:docs/plans/x.md'] = '# The plan, revised')],
      [
        'commit list',
        (t) =>
          t.setCommits([
            { sha: 'c1', message: 'add limiter', author: 'a', committed_at: null },
            { sha: 'c2', message: 'tune limiter', author: 'a', committed_at: null },
          ]),
      ],
      ['model', (t) => t.setModel({ provider: 'openrouter', model: 'other/model' })],
    ];
    for (const [name, change] of cases) {
      files['sha1:docs/plans/x.md'] = '# The plan';
      const t = setup({
        pull: makePull({ body: 'Plan: [x](docs/plans/x.md)' }),
        github: new MockGitHubClient({ files }),
      });
      await t.service.forReview('ws', 'pr1');
      change(t);
      await t.service.forReview('ws', 'pr1');
      expect(t.llmCalls(), name).toBe(2);
      await t.service.forReview('ws', 'pr1');
      expect(t.llmCalls(), name).toBe(2);
    }
  });

  it('fetches a linked doc at the head SHA as explicit, and reads it from the clone without a token', async () => {
    const github = new MockGitHubClient({ files: { 'sha1:docs/plans/x.md': '# The plan' } });
    const t = setup({ pull: makePull({ body: 'Plan: [x](docs/plans/x.md)' }), github });
    const { record } = await t.service.forReview('ws', 'pr1');
    expect(record!.confidence).toBe('explicit');
    const doc = record!.sources.find((s) => s.kind === 'doc')!;
    expect(doc).toMatchObject({ fetched: true, ref: 'sha1', label: 'docs/plans/x.md' });
    expect(doc.url).toBe('https://github.com/acme/widgets/blob/feat/limit/docs/plans/x.md');
    expect(sentPrompt(t)).toContain('# The plan');

    const offline = setup({ pull: makePull({ body: 'See `docs/plans/x.md` and #9' }), github: 'none' });
    const res = await offline.service.forReview('ws', 'pr1');
    expect(offline.cloneReads).toEqual(['docs/plans/x.md']);
    expect(res.record!.sources.find((s) => s.kind === 'doc')).toMatchObject({ fetched: true, ref: 'clone' });
  });

  it('records other hosts and repositories without ever requesting them', async () => {
    const github = new MockGitHubClient();
    // acme/private#3 has the PR's owner but another (possibly private) repository
    const body = '[n](https://notion.so/p) https://github.com/other/repo/blob/main/docs/x.md, other/repo#5 and acme/private#3';
    const t = setup({ pull: makePull({ body }), github });
    const { record } = await t.service.forReview('ws', 'pr1');
    const external = record!.sources.filter((s) => s.kind === 'external_link');
    expect(external).toHaveLength(2);
    expect(external.every((s) => !s.fetched && s.url === null)).toBe(true);
    const crossIssues = record!.sources.filter((s) => s.kind === 'issue');
    expect(crossIssues.map((s) => s.label)).toEqual(['other/repo#5', 'acme/private#3']);
    expect(crossIssues.every((s) => !s.fetched && s.note === 'other repository')).toBe(true);
    expect(github.calls.filter((c) => c.method === 'getFileContent' || c.method === 'getIssue')).toEqual([]);
  });

  it('falls back to references in the body when GraphQL fails, and drops pull requests', async () => {
    const github = new MockGitHubClient({
      closingIssues: 'throw',
      issues: {
        3: { number: 3, title: 'Real issue', body: 'Do the thing', state: 'open' },
        4: { number: 4, title: 'A PR', body: 'x', state: 'open', is_pull_request: true },
      },
    });
    const t = setup({ pull: makePull({ body: 'Fixes #3 and see #4' }), github });
    const { record } = await t.service.forReview('ws', 'pr1');
    expect(record!.sources.filter((s) => s.kind === 'issue').map((s) => s.label)).toEqual(['#3 Real issue']);
    expect(record!.confidence).toBe('explicit');
  });

  it('builds a weak intent from indirect data with no body, and when the model says unclear', async () => {
    const t = setup({ pull: makePull({ body: null }) });
    const { record } = await t.service.forReview('ws', 'pr1');
    expect(record!.confidence).toBe('weak');
    expect(record!.sources.map((s) => s.kind)).toEqual(['pr_title', 'branch', 'commits', 'paths']);

    const llm = new MockLLMProvider('openai', {
      structuredBySchema: { IntentClassification: { ...CLASSIFICATION, unclear: true } },
    });
    expect((await setup({ llm }).service.forReview('ws', 'pr1')).record!.confidence).toBe('weak');
  });

  it('stores a failure without throwing, honours the backoff, and does not keep an earlier intent', async () => {
    const fixtures: Record<string, unknown> = { IntentClassification: CLASSIFICATION };
    const t = setup({ llm: new MockLLMProvider('openai', { structuredBySchema: fixtures }) });
    await t.service.forReview('ws', 'pr1');
    // the mock keeps the object it is given, so swapping the fixture makes the next call fail
    t.setPull(makePull({ title: 'changed' }));
    fixtures.IntentClassification = { nope: 1 };
    const first = await t.service.forReview('ws', 'pr1');
    expect(first.record).toMatchObject({ status: 'failed', intent: '', in_scope: [], risk_areas: [] });
    expect(first.note).toMatch(/schema/i);
    expect(t.llmCalls()).toBe(2);
    expect((await t.service.forReview('ws', 'pr1')).record!.status).toBe('failed');
    expect(t.llmCalls()).toBe(2);
    t.store.clock = new Date('2026-01-01T00:11:00Z');
    await t.service.forReview('ws', 'pr1');
    expect(t.llmCalls()).toBe(3);
  });

  it('reclassifies once when the stored record came from an older prompt version', async () => {
    const t = setup();
    await t.service.forReview('ws', 'pr1');
    const stored = t.store.rows.get('pr1')!;
    t.store.rows.set('pr1', { ...stored, input_hash: 'hash-from-intent-v1', risk_areas: [] });
    const r = await t.service.forReview('ws', 'pr1');
    expect(r.cached).toBe(false);
    expect(r.record!.risk_areas).toHaveLength(1);
    await t.service.forReview('ws', 'pr1');
    expect(t.llmCalls()).toBe(2);
  });

  it('shares one LLM call between concurrent reviews, and answers a missing PR with no record', async () => {
    const t = setup();
    const [a, b] = await Promise.all([t.service.forReview('ws', 'pr1'), t.service.forReview('ws', 'pr1')]);
    expect(t.llmCalls()).toBe(1);
    expect(a.record!.input_hash).toBe(b.record!.input_hash);
    expect(await t.service.forReview('ws', 'nope')).toMatchObject({ record: null });
  });
});

describe('IntentService.get / recompute', () => {
  it('get makes no LLM or GitHub call and flags a moved head as stale', async () => {
    const t = setup();
    expect(await t.service.get('ws', 'pr1')).toEqual({ intent: null, stale: false });
    await t.service.forReview('ws', 'pr1');
    const gh = (t.github as MockGitHubClient).calls.length;
    const llm = t.llm.calls.length;
    t.setPull(makePull({ headSha: 'sha2' }));
    const res = await t.service.get('ws', 'pr1');
    expect(res.stale).toBe(true);
    expect(res.intent!.status).toBe('ready');
    expect((t.github as MockGitHubClient).calls.length).toBe(gh);
    expect(t.llm.calls.length).toBe(llm);
    await expect(t.service.get('ws', 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('recompute always calls the model; a failure is stored and thrown as 502 intent_failed', async () => {
    const t = setup();
    await t.service.forReview('ws', 'pr1');
    const res = await t.service.recompute('ws', 'pr1');
    expect(t.llmCalls()).toBe(2);
    expect(res.intent!.status).toBe('ready');
    expect(res.stale).toBe(false);

    const bad = setup({ llm: new MockLLMProvider('openai', { structuredBySchema: { IntentClassification: {} } }) });
    await expect(bad.service.recompute('ws', 'pr1')).rejects.toMatchObject({
      statusCode: 502,
      details: { reason: 'intent_failed' },
    });
    expect(bad.store.rows.get('pr1')!.status).toBe('failed');
  });

  it('recompute rethrows a missing key unchanged', async () => {
    const t = setup();
    const svc = new IntentService({
      store: t.store,
      pulls: { getById: async () => makePull(), filesAndCommits: async () => ({ files: [], commits: [] }) },
      repos: { getById: async () => repo },
      github: async () => new MockGitHubClient(),
      readClone: async () => null,
      llm: async () => {
        throw new NotConfiguredError('no key');
      },
      model: async () => ({ provider: 'openrouter', model: 'm' }),
    });
    await expect(svc.recompute('ws', 'pr1')).rejects.toBeInstanceOf(NotConfiguredError);
  });
});
