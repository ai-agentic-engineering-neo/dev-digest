import { describe, it, expect, vi } from 'vitest';
import type { IssueMeta, LLMProvider } from '@devdigest/shared';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { IntentService } from '../src/modules/intent/service.js';
import type {
  IntentProgress,
  IntentPullContext,
  IntentServiceDeps,
  NewStoredIntent,
  StoredIntent,
} from '../src/modules/intent/types.js';
import type { IntentDerivation } from '../src/modules/intent/constants.js';

const DERIVATION: IntentDerivation = {
  intent: 'Add rate limiting to public API endpoints to prevent abuse.',
  in_scope: ['Add middleware', 'Apply to /api/public/*'],
  out_of_scope: ['Authentication changes'],
  risk_areas: [{ kind: 'dependency', label: 'New dependency: ioredis' }],
  self_confidence: 0.9,
  basis: 'issue #12 + spec docs/rl.md',
};

function makeCtx(body: string | null, headSha = 'a1b2c3d'): IntentPullContext {
  return {
    pull: { id: 'pr1', number: 50, title: 'Add rate limiting', body, branch: 'feat/rl', base: 'main', headSha },
    repo: { ref: { owner: 'acme', name: 'api' }, fullName: 'acme/api' },
    commits: ['feat: limiter'],
    files: [
      { path: 'src/rl.ts', additions: 10, deletions: 0, patch: '@@ -0,0 +1 @@\n+export const rl = 1;' },
      { path: 'docs/new-plan.md', additions: 2, deletions: 0, patch: '@@ -0,0 +1,2 @@\n+# Plan\n+Limit /api/public' },
    ],
  };
}

function setup(opts: {
  body?: string | null;
  files?: Record<string, string>;
  issueFails?: boolean;
  llm?: LLMProvider;
} = {}) {
  let ctx = makeCtx(opts.body === undefined ? 'Closes #12. Spec: docs/rl.md' : opts.body);
  let stored: StoredIntent | undefined;
  const llm = opts.llm ?? new MockLLMProvider('anthropic', { structuredBySchema: { IntentDerivation: DERIVATION } });
  const issue = vi.fn(async (_r: unknown, n: number): Promise<IssueMeta> => {
    if (opts.issueFails) throw new Error('Not Found');
    return { number: n, title: 'Abuse on public API', body: 'Rate-limit it.', state: 'open' };
  });
  const readFileAt = vi.fn(async (_r: unknown, _ref: string, path: string) => {
    const c = opts.files?.[path];
    if (c === undefined) throw new Error('missing');
    return c;
  });
  const llmFactory = vi.fn(async () => llm);
  const warn = vi.fn();
  const deps: IntentServiceDeps = {
    intents: {
      get: async () => stored,
      upsert: async (row: NewStoredIntent) => (stored = { ...row, derivedAt: new Date('2026-12-01T00:00:00Z') }),
    },
    pulls: {
      load: async (ws, id) => (ws === 'ws' && id === 'pr1' ? ctx : undefined),
      headSha: async (ws, id) => (ws === 'ws' && id === 'pr1' ? ctx.pull.headSha : undefined),
    },
    issue,
    readFileAt,
    modelChoice: async () => ({ provider: 'anthropic', model: 'claude-haiku-5-5' }),
    llm: llmFactory,
    log: { info: vi.fn(), warn },
  };
  const lines: string[] = [];
  const progress: IntentProgress = {
    info: (m) => lines.push(`info ${m}`),
    tool: (m) => lines.push(`tool ${m}`),
    result: (m) => lines.push(`result ${m}`),
    warn: (m) => lines.push(`warn ${m}`),
  };
  return {
    service: new IntentService(deps),
    llm,
    issue,
    readFileAt,
    llmFactory,
    warn,
    lines,
    progress,
    moveHead: (sha: string) => (ctx = { ...ctx, pull: { ...ctx.pull, headSha: sha } }),
  };
}

const structuredCalls = (llm: LLMProvider) =>
  (llm as MockLLMProvider).calls.filter((c) => c.method === 'completeStructured');

describe('IntentService', () => {
  it('derives from issue + spec at the head SHA with high confidence, no temperature', async () => {
    const t = setup({ files: { 'docs/rl.md': '# Rate limiting\nLimit public endpoints.' } });
    const out = await t.service.deriveForReview('ws', 'pr1', t.progress);

    expect(out!.record).toMatchObject({
      intent: DERIVATION.intent,
      confidence: 'high',
      confidence_score: 0.9,
      head_sha: 'a1b2c3d',
      stale: false,
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
      cost_usd: 0.001,
    });
    expect(out!.specsRead).toEqual(['docs/rl.md']);
    expect(t.readFileAt).toHaveBeenCalledWith({ owner: 'acme', name: 'api' }, 'a1b2c3d', 'docs/rl.md');
    const req = structuredCalls(t.llm)[0]!.req as { schemaName: string; temperature?: number; messages: { content: string }[] };
    expect(req.schemaName).toBe('IntentDerivation');
    expect(req.temperature).toBeUndefined();
    expect(req.messages[1]!.content).toContain('<untrusted source="issue:#12">');
    expect(req.messages[1]!.content).toContain('<untrusted source="spec:docs/rl.md">');
    expect(t.lines.some((l) => l.startsWith('result Intent: high (0.90) via'))).toBe(true);
  });

  it('reuses the cache for the same head + inputs; force and a moved head re-derive', async () => {
    const t = setup({ files: { 'docs/rl.md': 'spec' } });
    await t.service.deriveForReview('ws', 'pr1', t.progress);
    t.issue.mockClear();
    const again = await t.service.deriveForReview('ws', 'pr1', t.progress);
    expect(structuredCalls(t.llm)).toHaveLength(1);
    expect(t.issue).not.toHaveBeenCalled();
    expect(again!.specsRead).toEqual(['docs/rl.md']);
    expect(t.lines.some((l) => l.includes('reused from cache'))).toBe(true);

    await t.service.derive('ws', 'pr1', { force: true });
    expect(structuredCalls(t.llm)).toHaveLength(2);

    t.moveHead('ffff000');
    await t.service.deriveForReview('ws', 'pr1', t.progress);
    expect(structuredCalls(t.llm)).toHaveLength(3);
  });

  it('get() marks the stored intent stale after the head moves; null before any derive', async () => {
    const t = setup({ files: { 'docs/rl.md': 'spec' } });
    expect(await t.service.get('ws', 'pr1')).toBeNull();
    await t.service.derive('ws', 'pr1');
    expect((await t.service.get('ws', 'pr1'))!.stale).toBe(false);
    t.moveHead('ffff000');
    expect((await t.service.get('ws', 'pr1'))!.stale).toBe(true);
    await expect(t.service.get('other-ws', 'pr1')).rejects.toThrow('Pull request not found');
  });

  it('an unreachable issue and spec cap confidence at medium', async () => {
    const t = setup({ issueFails: true });
    const out = await t.service.deriveForReview('ws', 'pr1', t.progress);
    const sources = out!.record.sources!;
    expect(sources).toEqual(
      expect.arrayContaining([
        { kind: 'issue', ref: '#12', status: 'unreachable' },
        { kind: 'spec', ref: 'docs/rl.md', status: 'unreachable' },
      ]),
    );
    // Body "Closes #12. Spec: docs/rl.md" is < 30 meaningful chars → no description.
    expect(out!.record.confidence_score).toBe(0.39);
    expect(out!.record.confidence).toBe('low');
    expect(out!.specsRead).toEqual([]);
  });

  it('falls back to the diff’s added lines for a spec the PR adds', async () => {
    const t = setup({ body: 'Implements docs/new-plan.md for the public API rate limiting work.' });
    const out = await t.service.deriveForReview('ws', 'pr1', t.progress);
    expect(out!.record.sources).toEqual(
      expect.arrayContaining([
        { kind: 'plan', ref: 'docs/new-plan.md', status: 'truncated', note: 'added lines from the diff' },
        { kind: 'description', ref: 'body', status: 'used' },
      ]),
    );
    expect(out!.specsRead).toEqual(['docs/new-plan.md']);
    expect(out!.record.confidence).toBe('high');
  });

  it('no description / issue / spec → low confidence from indirect evidence only', async () => {
    const t = setup({ body: null });
    const out = await t.service.deriveForReview('ws', 'pr1', t.progress);
    expect(out!.record.confidence).toBe('low');
    expect(out!.record.sources!.map((s) => s.kind)).toEqual(['title', 'branch', 'commits', 'files']);
  });

  it('never throws for a review: LLM error / missing key → null with a warning', async () => {
    const failing = new MockLLMProvider('anthropic', { structuredBySchema: {} }); // fixture fails schema
    const t = setup({ llm: failing });
    expect(await t.service.deriveForReview('ws', 'pr1', t.progress)).toBeNull();
    expect(t.lines.some((l) => l.startsWith('warn Intent unavailable — continuing without it'))).toBe(true);
    expect(t.warn).toHaveBeenCalled();

    const t2 = setup();
    t2.llmFactory.mockRejectedValueOnce(new Error('ANTHROPIC_API_KEY is not configured'));
    expect(await t2.service.deriveForReview('ws', 'pr1', t2.progress)).toBeNull();
    expect(await t2.service.deriveForReview('other-ws', 'pr1', t2.progress)).toBeNull();
    // ...while the HTTP path surfaces the error.
    await expect(t2.service.derive('other-ws', 'pr1')).rejects.toThrow('Pull request not found');
  });
});
