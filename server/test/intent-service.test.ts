import { describe, expect, it, vi } from 'vitest';
import { IntentService, type IntentServiceDeps } from '../src/modules/intent/service.js';
import type { IntentPull, IntentStore, StoredPrIntent } from '../src/modules/intent/ports.js';
import { MockDocUrlFetcher, MockRepoDocReader } from '../src/adapters/mocks.js';
import { AppError, ConfigError, NotFoundError } from '../src/platform/errors.js';

const PR: IntentPull = {
  id: 'pr-1',
  repoId: 'repo-1',
  number: 7,
  title: 'Add rate limiting',
  body: 'Adds a token bucket to the login route so brute force attempts are throttled. Closes #12. See docs/plan.md',
  branch: 'feat/rate-limit',
  base: 'main',
  headSha: 'abcdef1234567',
};

function fakeStore(over: { stored?: StoredPrIntent; pull?: IntentPull | null } = {}) {
  let stored = over.stored;
  const store: IntentStore = {
    getPull: async (_w, id) => (over.pull === null ? undefined : id === PR.id ? (over.pull ?? PR) : undefined),
    getRepo: async () => ({ owner: 'o', name: 'r', defaultBranch: 'main' }),
    getPrFiles: async () => [{ path: 'src/login.ts', additions: 10, deletions: 2, patch: null }],
    getPrCommits: async () => [{ sha: '1', message: 'feat: rate limit' }],
    getIntent: async () => stored,
    upsertIntent: async (_id, v) => {
      stored = v;
    },
  };
  return { store, saved: () => stored };
}

const classifyResult = {
  intent: {
    intent: 'Throttle login attempts',
    in_scope: ['login route'],
    out_of_scope: [],
    risk_areas: [{ label: 'Auth surface touched', kind: 'auth' as const }],
    confidence: 0.9,
  },
  tokensIn: 100,
  tokensOut: 50,
  costUsd: 0.001,
  raw: '{}',
};

function make(over: Partial<IntentServiceDeps> & { stored?: StoredPrIntent } = {}) {
  const { store, saved } = fakeStore(over.stored ? { stored: over.stored } : {});
  const classify = vi.fn(async () => classifyResult);
  const deps: IntentServiceDeps = {
    store,
    github: async () => ({
      getIssue: async (_r, n) => ({ number: n, title: 'Login brute force', body: 'throttle it', state: 'open' }),
    }),
    docReader: new MockRepoDocReader({ 'docs/plan.md': { text: '# Plan\nthrottle', ref: 'head' } }),
    urlFetcher: new MockDocUrlFetcher(),
    allowlist: async () => [],
    classifier: async () => ({ llm: {} as never, provider: 'openrouter', model: 'm' }),
    classify: classify as never,
    ...over,
  };
  return { svc: new IntentService(deps), classify, saved };
}

describe('IntentService', () => {
  it('derives, stores and reports high evidence with linked issue + doc', async () => {
    const { svc, classify, saved } = make();
    const res = await svc.ensure('ws', PR.id);
    expect(res.cached).toBe(false);
    expect(classify).toHaveBeenCalledTimes(1);
    expect(res.record.evidence_level).toBe('high');
    expect(res.record.stale).toBe(false);
    expect(res.record.confidence).toBeCloseTo(0.9);
    expect(saved()?.head_sha).toBe(PR.headSha);
    const kinds = res.record.sources.filter((s) => s.status === 'used').map((s) => s.kind);
    expect(kinds).toEqual(expect.arrayContaining(['issue', 'repo_doc', 'title', 'description']));
  });

  it('returns the cached intent when head sha and inputs match (no LLM call)', async () => {
    const first = make();
    await first.svc.ensure('ws', PR.id);
    const { svc, classify } = make({ stored: first.saved()! });
    const res = await svc.ensure('ws', PR.id);
    expect(res.cached).toBe(true);
    expect(classify).not.toHaveBeenCalled();
  });

  it('regenerate bypasses the cache', async () => {
    const first = make();
    await first.svc.ensure('ws', PR.id);
    const { svc, classify } = make({ stored: first.saved()! });
    const out = await svc.regenerate('ws', PR.id);
    expect(classify).toHaveBeenCalledTimes(1);
    expect(out.intent?.intent).toBe('Throttle login attempts');
  });

  it('GET marks a stored intent stale once the head moved', async () => {
    const first = make();
    await first.svc.ensure('ws', PR.id);
    const moved = fakeStore({ stored: first.saved()!, pull: { ...PR, headSha: 'ffffff0000000' } });
    const s2 = new IntentService({
      store: moved.store,
      github: async () => ({ getIssue: async () => ({ number: 1, title: '', state: 'open' }) }),
      docReader: new MockRepoDocReader(),
      urlFetcher: new MockDocUrlFetcher(),
      allowlist: async () => [],
      classifier: async () => ({ llm: {} as never, provider: 'p', model: 'm' }),
    });
    expect((await s2.get('ws', PR.id)).intent?.stale).toBe(true);
  });

  it('GET returns { intent: null } before any derivation and 404 for a foreign PR', async () => {
    const { svc } = make();
    expect(await svc.get('ws', PR.id)).toEqual({ intent: null });
    await expect(svc.get('ws', 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('keeps going when the GitHub token or a doc is missing (medium evidence)', async () => {
    const { svc } = make({
      github: async () => {
        throw new ConfigError('no token');
      },
      docReader: new MockRepoDocReader(),
    });
    const res = await svc.ensure('ws', PR.id);
    expect(res.record.evidence_level).toBe('medium');
    const issue = res.record.sources.find((s) => s.kind === 'issue');
    expect(issue).toMatchObject({ status: 'skipped', reason: 'github_unavailable' });
    expect(res.record.sources.find((s) => s.kind === 'repo_doc')).toMatchObject({ status: 'failed' });
  });

  it('maps a missing LLM key to intent_llm_unavailable (400)', async () => {
    const { svc } = make({
      classifier: async () => {
        throw new ConfigError('No LLM provider key');
      },
    });
    await expect(svc.ensure('ws', PR.id)).rejects.toMatchObject({ code: 'intent_llm_unavailable', statusCode: 400 });
  });

  it('maps a classifier failure to intent_failed (502) and stores nothing', async () => {
    const { svc, saved } = make({
      classify: (async () => {
        throw new Error('boom');
      }) as never,
    });
    const err = await svc.ensure('ws', PR.id).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ code: 'intent_failed', statusCode: 502 });
    expect(saved()).toBeUndefined();
  });

  it('dedupes concurrent derivations of the same PR', async () => {
    const { svc, classify } = make();
    await Promise.all([svc.ensure('ws', PR.id), svc.ensure('ws', PR.id)]);
    expect(classify).toHaveBeenCalledTimes(1);
  });
});
