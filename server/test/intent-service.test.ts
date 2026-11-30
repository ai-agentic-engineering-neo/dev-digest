import { describe, expect, it } from 'vitest';
import type { IntentClassification, PrDetail, PrIntentRecord } from '@devdigest/shared';
import { MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { ConfigError, ExternalServiceError, NotFoundError } from '../src/platform/errors.js';
import { IntentService, type IntentServiceDeps } from '../src/modules/intent/service.js';
import type {
  IntentEvents,
  IntentPull,
  IntentPullFile,
  IntentRepository,
  Logger,
  NewPrIntent,
} from '../src/modules/intent/ports.js';

const WS = 'ws1';
const SECRET_PATCH = '@@ -1,2 +1,3 @@ export function limit()\n-const oldLine = 1;\n+const apiSecret = "sk_live_DO_NOT_SEND";\n context';

const PULL: IntentPull = {
  id: 'pr1',
  number: 7,
  title: 'Add rate limiting',
  body: 'Add a limiter. Closes #12.',
  headSha: 'aaa111',
  owner: 'acme',
  name: 'api',
};

const CLASSIFICATION: IntentClassification = {
  summary: 'Adds rate limiting to the public API.',
  in_scope: ['rate limiter middleware'],
  out_of_scope: ['auth changes'],
  confidence: 'high',
  missing_context: [],
};

class InMemoryIntents implements IntentRepository {
  pull: IntentPull = { ...PULL };
  files: IntentPullFile[] = [{ path: 'src/limit.ts', additions: 1, deletions: 1, patch: SECRET_PATCH }];
  stored: PrIntentRecord | null = null;
  upserts: NewPrIntent[] = [];
  syncs: { body: string | null; headSha: string }[] = [];

  async findPull(workspaceId: string, prId: string) {
    return workspaceId === WS && prId === this.pull.id ? { ...this.pull } : null;
  }
  async listFiles() {
    return this.files;
  }
  async get(workspaceId: string, prId: string) {
    return workspaceId === WS && prId === this.pull.id ? this.stored : null;
  }
  async upsert(workspaceId: string, i: NewPrIntent): Promise<PrIntentRecord | null> {
    if (workspaceId !== WS) return null;
    this.upserts.push(i);
    this.stored = {
      pr_id: i.prId,
      head_sha: i.headSha,
      summary: i.summary,
      in_scope: i.inScope,
      out_of_scope: i.outOfScope,
      confidence: i.confidence,
      sources: i.sources,
      missing_context: i.missingContext,
      provider: i.provider,
      model: i.model,
      derived_at: new Date().toISOString(),
      trace: i.trace,
    };
    return this.stored;
  }
  async syncPullSnapshot(_ws: string, _prId: string, snapshot: { body: string | null; headSha: string }) {
    this.syncs.push(snapshot);
    this.pull = { ...this.pull, body: snapshot.body, headSha: snapshot.headSha };
  }
}

class RecordingLog implements Logger {
  lines: { obj: object; msg: string }[] = [];
  info(obj: object, msg: string) {
    this.lines.push({ obj, msg });
  }
  warn(obj: object, msg: string) {
    this.lines.push({ obj, msg });
  }
}

function detail(over: Partial<PrDetail> = {}): Partial<PrDetail> {
  return {
    number: PULL.number,
    title: PULL.title,
    body: PULL.body,
    head_sha: PULL.headSha,
    files: [{ path: 'src/limit.ts', additions: 1, deletions: 1, patch: SECRET_PATCH }],
    ...over,
  };
}

function setup(opts: {
  github?: MockGitHubClient | null;
  classification?: IntentClassification;
} = {}) {
  const repo = new InMemoryIntents();
  const llm = new MockLLMProvider('openai', {
    structuredBySchema: { IntentClassification: opts.classification ?? CLASSIFICATION },
  });
  const github = opts.github === undefined ? new MockGitHubClient({ detail: detail() }) : opts.github;
  const log = new RecordingLog();
  const deps: IntentServiceDeps = {
    repo,
    github: async () => {
      if (!github) throw new ConfigError('GITHUB_TOKEN is not configured');
      return github;
    },
    llm: async () => llm,
    resolveModel: async () => ({ provider: 'openrouter', model: 'google/gemini-2.5-flash-lite' }),
    tokenizer: { count: (text: string) => Math.ceil(text.length / 4) },
    log,
  };
  return { service: new IntentService(deps), repo, llm, github, log };
}

function structuredCalls(llm: MockLLMProvider) {
  return llm.calls.filter((c) => c.method === 'completeStructured');
}

function promptText(llm: MockLLMProvider): string {
  const req = structuredCalls(llm)[0]!.req as { messages: { content: string }[] };
  return req.messages.map((m) => m.content).join('\n');
}

describe('IntentService.derive', () => {
  it('derives from fresh GitHub text, linked issue and hunk headers; never sends diff bodies', async () => {
    const { service, repo, llm, log } = setup();
    const res = await service.derive(WS, PULL.id);

    expect(res.stale).toBe(false);
    expect(res.current_head_sha).toBe('aaa111');
    expect(res.intent).toMatchObject({
      summary: CLASSIFICATION.summary,
      head_sha: 'aaa111',
      confidence: 'high',
      provider: 'openrouter',
      model: 'google/gemini-2.5-flash-lite',
    });
    expect(res.intent!.sources.map((s) => [s.kind, s.ref, s.status])).toEqual([
      ['description', '#7', 'fetched'],
      ['linked_issue', '#12', 'fetched'],
      ['files', '1 file(s)', 'fetched'],
    ]);

    const req = structuredCalls(llm)[0]!.req as { schemaName: string; requireParameters?: boolean };
    expect(req.schemaName).toBe('IntentClassification');
    expect(req.requireParameters).toBe(true);
    const prompt = promptText(llm);
    expect(prompt).toContain('@@ -1,2 +1,3 @@ export function limit()');
    expect(prompt).not.toContain('sk_live_DO_NOT_SEND');
    expect(prompt).not.toContain('oldLine');

    // Call record: sizes, tokens, sources — no prompt text.
    const trace = repo.upserts[0]!.trace;
    expect(trace.call).toBe('intent_classifier');
    expect(trace.parts.map((p) => p.name)).toEqual(['system', 'title', 'description', 'linked_issues', 'files']);
    expect(trace.parts.every((p) => p.tokens_est >= 0)).toBe(true);
    expect(trace).toMatchObject({ tokens_in: 100, tokens_out: 50, cost_usd: 0.001, attempts: 1 });
    expect(JSON.stringify(trace)).not.toContain('Add a limiter');

    const line = log.lines.find((l) => l.msg === 'intent: classifier call')!;
    expect(line.obj).toMatchObject({ call: 'intent_classifier', provider: 'openrouter' });
    expect(JSON.stringify(line.obj)).not.toContain('Add a limiter');
    expect(JSON.stringify(line.obj)).not.toContain('sk_live');
  });

  it('is idempotent per head SHA: no model call without force, one with force', async () => {
    const { service, llm } = setup();
    await service.derive(WS, PULL.id);
    await service.derive(WS, PULL.id);
    expect(structuredCalls(llm)).toHaveLength(1);
    await service.derive(WS, PULL.id, { force: true });
    expect(structuredCalls(llm)).toHaveLength(2);
  });

  it('shares one call between concurrent derivations of the same PR (single-flight)', async () => {
    const { service, llm } = setup();
    const [a, b] = await Promise.all([
      service.derive(WS, PULL.id, { force: true }),
      service.derive(WS, PULL.id, { force: true }),
    ]);
    expect(structuredCalls(llm)).toHaveLength(1);
    expect(a.intent!.derived_at).toBe(b.intent!.derived_at);
  });

  it('shares one call between POST /intent derive and review start for the same PR', async () => {
    const { service, llm } = setup();
    const [route, review] = await Promise.all([
      service.derive(WS, PULL.id, { force: true }),
      service.ensureForReview(WS, PULL.id, { reviewHeadSha: PULL.headSha }),
    ]);
    expect(structuredCalls(llm)).toHaveLength(1);
    expect(review).toMatchObject({ reused: false, stale: false });
    expect(review.record.derived_at).toBe(route.intent!.derived_at);
  });

  it('refreshes the PR body/head SHA when GitHub differs, and stores the intent for the new head', async () => {
    const github = new MockGitHubClient({ detail: detail({ head_sha: 'bbb222', body: 'New body. Fixes #12.' }) });
    const { service, repo } = setup({ github });
    const res = await service.derive(WS, PULL.id);
    expect(repo.syncs).toEqual([{ body: 'New body. Fixes #12.', headSha: 'bbb222' }]);
    expect(res.intent!.head_sha).toBe('bbb222');
    expect(res.current_head_sha).toBe('bbb222');
    expect(res.stale).toBe(false);
  });

  it('offline: uses the DB copy, marks the description unavailable and lowers confidence', async () => {
    const { service, repo, llm } = setup({ github: null });
    const res = await service.derive(WS, PULL.id);
    expect(structuredCalls(llm)).toHaveLength(1);
    expect(promptText(llm)).toContain('Add a limiter.');
    const desc = res.intent!.sources.find((s) => s.kind === 'description')!;
    expect(desc).toMatchObject({ status: 'unavailable', reason: 'offline' });
    // #12 could not be fetched either → two unavailable → high drops to low.
    expect(res.intent!.sources.find((s) => s.ref === '#12')).toMatchObject({ status: 'unavailable', reason: 'offline' });
    expect(res.intent!.confidence).toBe('low');
    expect(repo.syncs).toEqual([]);
  });

  it('a non-GitHub link is listed as unavailable + missing context, lowers confidence, and is never fetched', async () => {
    const github = new MockGitHubClient({
      detail: detail({
        body: 'Implements https://acme.atlassian.net/browse/PAY-12?jwt=SECRET per docs/rate-plan.md',
      }),
      repoFiles: { 'docs/rate-plan.md': '# Plan\nLimit public endpoints.' },
    });
    const { service, llm } = setup({ github });
    const res = await service.derive(WS, PULL.id);
    const intent = res.intent!;

    expect(intent.sources).toContainEqual({
      kind: 'linked_issue',
      ref: 'https://acme.atlassian.net/browse/PAY-12',
      status: 'unavailable',
      reason: 'not a GitHub link',
    });
    expect(intent.sources).toContainEqual(
      expect.objectContaining({ kind: 'plan', ref: 'docs/rate-plan.md', status: 'fetched' }),
    );
    expect(intent.missing_context[0]).toContain('https://acme.atlassian.net/browse/PAY-12');
    expect(JSON.stringify(intent)).not.toContain('SECRET');
    expect(intent.confidence).toBe('medium');
    // Only the same-repo doc was read, at the PR head SHA.
    expect(github.fileReads).toEqual([
      { repo: { owner: 'acme', name: 'api' }, path: 'docs/rate-plan.md', ref: 'aaa111', maxBytes: 8000 },
    ]);
    const prompt = promptText(llm);
    expect(prompt).toContain('Limit public endpoints.');
    expect(prompt).toContain('Unavailable sources');
  });

  it('never reads issues in other repos, from the body or from closing references', async () => {
    const github = new MockGitHubClient({
      detail: detail({ body: 'Fixes other-org/private#5. Closes #9.' }),
      closingIssues: [{ repo: { owner: 'other-org', name: 'secret' }, number: 1, title: 'Private', body: 'PRIVATE TEXT' }],
    });
    const { service, llm } = setup({ github });
    const res = await service.derive(WS, PULL.id);
    expect(github.issueReads).toEqual([{ repo: { owner: 'acme', name: 'api' }, n: 9 }]);
    for (const ref of ['other-org/secret#1', 'other-org/private#5']) {
      expect(res.intent!.sources).toContainEqual({ kind: 'linked_issue', ref, status: 'unavailable', reason: 'cross-repo link' });
    }
    expect(promptText(llm)).not.toContain('PRIVATE TEXT');
  });

  it('a linked issue that cannot be fetched is listed as unavailable, not invented', async () => {
    const github = new MockGitHubClient({ detail: detail({ body: 'Closes #404.' }), missingIssues: [404] });
    const { service, llm } = setup({ github });
    const res = await service.derive(WS, PULL.id);
    expect(res.intent!.sources).toContainEqual({
      kind: 'linked_issue',
      ref: '#404',
      status: 'unavailable',
      reason: 'not found',
    });
    expect(promptText(llm)).not.toContain('## Linked issues');
    expect(res.intent!.confidence).toBe('medium');
  });

  it('an empty description with nothing linked yields low confidence', async () => {
    const github = new MockGitHubClient({ detail: detail({ body: '' }) });
    const { service } = setup({ github });
    const res = await service.derive(WS, PULL.id);
    expect(res.intent!.sources[0]).toMatchObject({ kind: 'description', status: 'empty' });
    expect(res.intent!.confidence).toBe('low');
  });

  it('caps the model answer in code', async () => {
    const { service } = setup({
      classification: { ...CLASSIFICATION, in_scope: Array.from({ length: 30 }, (_, i) => `area ${i}`) },
    });
    const res = await service.derive(WS, PULL.id);
    expect(res.intent!.in_scope).toHaveLength(10);
  });

  it('a model failure becomes an ExternalServiceError without the provider message', async () => {
    const { service } = setup({ classification: { bad: true } as unknown as IntentClassification });
    await expect(service.derive(WS, PULL.id)).rejects.toBeInstanceOf(ExternalServiceError);
  });

  it('404 for an unknown PR', async () => {
    const { service } = setup();
    await expect(service.get(WS, 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('IntentService.get / ensureForReview', () => {
  it('get reports stale when the PR head moved', async () => {
    const { service, repo } = setup();
    expect(await service.get(WS, PULL.id)).toEqual({ intent: null, stale: false, current_head_sha: 'aaa111' });
    await service.derive(WS, PULL.id);
    repo.pull.headSha = 'ccc333';
    const res = await service.get(WS, PULL.id);
    expect(res.stale).toBe(true);
    expect(res.current_head_sha).toBe('ccc333');
  });

  it('derives once when nothing is stored and streams the call line to the Live Log', async () => {
    const { service, llm } = setup();
    const events: string[] = [];
    const sink: IntentEvents = { info: (m) => events.push(m), tool: (m) => events.push(m) };
    const ctx = await service.ensureForReview(WS, PULL.id, { reviewHeadSha: 'aaa111', events: sink });
    expect(ctx).toMatchObject({ stale: false, reused: false });
    expect(events.some((e) => e.startsWith('intent_classifier call:'))).toBe(true);

    const again = await service.ensureForReview(WS, PULL.id, { reviewHeadSha: 'aaa111' });
    expect(again.reused).toBe(true);
    expect(structuredCalls(llm)).toHaveLength(1);
  });

  it('reuses a stored intent for another head as stale (no re-derive at review start)', async () => {
    const { service, llm } = setup();
    await service.derive(WS, PULL.id);
    const ctx = await service.ensureForReview(WS, PULL.id, { reviewHeadSha: 'ddd444' });
    expect(ctx).toMatchObject({ stale: true, reused: true });
    expect(structuredCalls(llm)).toHaveLength(1);
  });

  it('propagates a missing model key so the review can continue without intent', async () => {
    const { repo } = setup();
    const failing = new IntentService({
      repo,
      github: async () => new MockGitHubClient(),
      llm: async () => {
        throw new ConfigError('OPENROUTER_API_KEY is not configured');
      },
      resolveModel: async () => ({ provider: 'openrouter', model: 'm' }),
      tokenizer: { count: () => 0 },
      log: new RecordingLog(),
    });
    await expect(failing.ensureForReview(WS, PULL.id, { reviewHeadSha: 'aaa111' })).rejects.toBeInstanceOf(
      ConfigError,
    );
    expect(repo.upserts).toEqual([]);
  });
});
