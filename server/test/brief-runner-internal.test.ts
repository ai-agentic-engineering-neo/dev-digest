import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { BlastRadius, LLMProvider } from '@devdigest/shared';
import { ConfigError } from '../src/platform/errors.js';

vi.mock('../src/modules/brief/domain/assemble.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/modules/brief/domain/assemble.js')>();
  return { ...actual, fitStorageLimit: vi.fn(actual.fitStorageLimit) };
});

import * as assemble from '../src/modules/brief/domain/assemble.js';
import { BriefGenerationRunner, type BriefRunnerDeps } from '../src/modules/brief/generate.js';
import { HANDLER_DEADLINE_MS, TERMINAL_WRITE_RESERVE_MS } from '../src/modules/brief/constants.js';
import type { BriefPrRow, FinishInput } from '../src/modules/brief/types.js';

/**
 * Handler deadline of the brief runner (spec pr-risk-brief, AC-31): one absolute deadline,
 * fake timers + fake ports; no provider, no DB.
 */

const PR: BriefPrRow = {
  id: 'pr1',
  workspaceId: 'ws1',
  repoId: 'repo1',
  number: 7,
  title: 'Add session store',
  author: 'a',
  body: null,
  branch: 'feat',
  base: 'main',
  headSha: 'h1',
  filesHeadSha: 'h1',
  additions: 3,
  deletions: 1,
  filesCount: 1,
};
const BLAST = {
  changed_symbols: [],
  downstream: [],
  summary: '',
  head_sha: 'h1',
  index_sha: null,
  indexed_at: null,
  degraded: true,
  reason: 'no_data',
  stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
  truncated: false,
} as unknown as BlastRadius;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const never = () => new Promise<never>(() => {});

interface Harness {
  deps: BriefRunnerDeps;
  llmCalls: Array<{ timeoutMs?: number; maxRetries?: number; transportRetries?: number }>;
  finishes: Array<{ input: FinishInput; remainingMs: number }>;
  start: number;
  hooks: { blast: () => Promise<BlastRadius>; resolve: () => Promise<void>; ownership: () => Promise<void> };
  run: () => Promise<void>;
}

function harness(): Harness {
  const start = Date.now();
  const llmCalls: Harness['llmCalls'] = [];
  const finishes: Harness['finishes'] = [];
  const hooks: Harness['hooks'] = {
    blast: async () => BLAST,
    resolve: async () => undefined,
    ownership: async () => undefined,
  };
  const llm = {
    id: 'openai',
    completeStructured: async (req: (typeof llmCalls)[number]) => {
      llmCalls.push(req);
      return { data: { summary: 'ok', risks: [], review_focus: [] }, model: 'm', tokensIn: 10, tokensOut: 5, costUsd: 0, raw: '', attempts: 1 };
    },
  } as unknown as LLMProvider;
  const deps: BriefRunnerDeps = {
    store: {
      markRunning: async () => true,
      getPrForJob: async () => PR,
      getPrFiles: async () => [{ path: 'src/a.ts', additions: 3, deletions: 1, patch: '@@ -1,1 +1,2 @@\n+x\n' }],
      getStoredIntent: async () => null,
      getFindingsForHead: async () => ({ reviewForHead: false, open: [], statuses: [] }),
      checkOwnership: async () => {
        await hooks.ownership();
        return { owned: true, headSha: 'h1', filesHeadSha: 'h1' };
      },
      readHeadSha: async () => 'h1',
      finish: async (_p: string, _g: string, input: FinishInput) => {
        finishes.push({ input, remainingMs: start + HANDLER_DEADLINE_MS - Date.now() });
        return true;
      },
    } as unknown as BriefRunnerDeps['store'],
    blast: { read: () => hooks.blast() },
    docs: { list: async () => null },
    model: {
      choose: async () => ({ provider: 'openai', model: 'gpt-4.1' }),
      resolve: async () => {
        await hooks.resolve();
        return { llm, provider: 'openai', model: 'gpt-4.1' };
      },
    },
    tokens: { count: (s: string) => Math.ceil(s.length / 4) },
    cost: { estimate: () => 0.001 },
    log: { info: () => undefined, warn: () => undefined },
    clock: { now: () => Date.now() },
    sha256: (t: string) => `sha:${t.length}`,
  };
  const runner = new BriefGenerationRunner(deps);
  return { deps, llmCalls, finishes, start, hooks, run: () => runner.run({ prId: 'pr1', generationId: 'g1' }) };
}

describe('brief runner deadline', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.mocked(assemble.fitStorageLimit).mockClear();
  });

  it('AC-31 happy path: one request with maxRetries 0, transportRetries 0 and the full 45 s window', async () => {
    const h = harness();
    await h.run();
    expect(h.llmCalls).toHaveLength(1);
    expect(h.llmCalls[0]).toMatchObject({ maxRetries: 0, transportRetries: 0, timeoutMs: 45000 });
    expect(h.finishes).toHaveLength(1);
    expect(h.finishes[0]!.input).toMatchObject({ status: 'succeeded', error: null });
    expect(h.finishes[0]!.input.brief).not.toBeNull();
  });

  it('AC-31 slow fact collection consumes the budget: no provider call, internal, terminal write attempted with the reserve left', async () => {
    const h = harness();
    h.hooks.blast = never;
    const done = h.run();
    await vi.advanceTimersByTimeAsync(HANDLER_DEADLINE_MS);
    await done;
    expect(h.llmCalls).toHaveLength(0);
    expect(h.finishes).toHaveLength(1);
    expect(h.finishes[0]!.input).toMatchObject({ status: 'failed', error: 'internal', brief: null });
    expect(h.finishes[0]!.remainingMs).toBeGreaterThanOrEqual(TERMINAL_WRITE_RESERVE_MS);
  });

  it('AC-31 a slow model resolution shrinks the LLM window to remaining minus the reserve', async () => {
    const h = harness();
    h.hooks.resolve = () => sleep(20_000);
    const done = h.run();
    await vi.advanceTimersByTimeAsync(20_000);
    await done;
    expect(h.llmCalls).toHaveLength(1);
    expect(h.llmCalls[0]!.timeoutMs).toBe(HANDLER_DEADLINE_MS - 20_000 - TERMINAL_WRITE_RESERVE_MS);
    expect(h.finishes[0]!.remainingMs).toBeGreaterThanOrEqual(TERMINAL_WRITE_RESERVE_MS);
  });

  it('AC-31 a model resolution that never returns ends internal with no request and the reserve left', async () => {
    const h = harness();
    h.hooks.resolve = never;
    const done = h.run();
    await vi.advanceTimersByTimeAsync(HANDLER_DEADLINE_MS);
    await done;
    expect(h.llmCalls).toHaveLength(0);
    expect(h.finishes[0]!.input).toMatchObject({ error: 'internal', brief: null });
    expect(h.finishes[0]!.remainingMs).toBeGreaterThanOrEqual(TERMINAL_WRITE_RESERVE_MS);
  });

  it('AC-31 a window under MIN_LLM_WINDOW_MS sends no request: llm_timeout with a degraded brief', async () => {
    const h = harness();
    h.hooks.ownership = () => sleep(50_000);
    const done = h.run();
    await vi.advanceTimersByTimeAsync(50_000);
    await done;
    expect(h.llmCalls).toHaveLength(0);
    expect(h.finishes[0]!.input).toMatchObject({ status: 'failed', error: 'llm_timeout' });
    expect(h.finishes[0]!.input.brief?.coverage).toMatchObject({ llm: 'failed', error: 'llm_timeout' });
    expect(h.finishes[0]!.remainingMs).toBeGreaterThanOrEqual(TERMINAL_WRITE_RESERVE_MS);
  });

  it('AC-31 no provider key: no request and a degraded brief', async () => {
    const h = harness();
    h.deps.model.resolve = async () => {
      throw new ConfigError('no key');
    };
    await h.run();
    expect(h.llmCalls).toHaveLength(0);
    expect(h.finishes[0]!.input).toMatchObject({ status: 'failed', error: 'no_llm_key', tokensIn: null });
    expect(h.finishes[0]!.input.brief?.summary).toBeNull();
  });

  it('AC-31 a degraded brief over the storage limit finishes with brief null and brief_too_large', async () => {
    const h = harness();
    h.deps.model.resolve = async () => {
      throw new ConfigError('no key');
    };
    vi.mocked(assemble.fitStorageLimit).mockReturnValue(null);
    await h.run();
    expect(h.finishes).toHaveLength(1);
    expect(h.finishes[0]!.input).toMatchObject({ status: 'failed', error: 'brief_too_large', brief: null });
  });

  it('AC-31 a store that throws on the terminal write never makes run() throw', async () => {
    const h = harness();
    h.deps.store.finish = async () => {
      throw new Error('db down');
    };
    await expect(h.run()).resolves.toBeUndefined();
  });

  it('AC-31 a head change seen at the ownership check ends revision_changed with the attempt group only', async () => {
    const h = harness();
    h.deps.store.checkOwnership = async () => ({ owned: true, headSha: 'h2', filesHeadSha: 'h1' });
    await h.run();
    expect(h.llmCalls).toHaveLength(0);
    expect(h.finishes[0]!.input).toMatchObject({ status: 'failed', error: 'revision_changed', brief: null });
  });

  it('AC-31 a lost lease at the ownership check writes nothing and sends no request', async () => {
    const h = harness();
    h.deps.store.checkOwnership = async () => ({ owned: false, headSha: 'h1', filesHeadSha: 'h1' });
    await h.run();
    expect(h.llmCalls).toHaveLength(0);
    expect(h.finishes).toHaveLength(0);
  });
});
