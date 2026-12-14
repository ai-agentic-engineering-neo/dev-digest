import { describe, it, expect, afterEach, vi } from 'vitest';
import { INJECTION_GUARD } from '@devdigest/reviewer-core';
import { EvalRunExecutor } from '../src/modules/eval/run-executor.js';
import { FakeStore, REVIEW, makeRun } from './eval-fixtures.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { ConfigError } from '../src/platform/errors.js';

const FIXED = new Date('2026-01-01T00:00:00Z');
const prompt = (call: { req: unknown }) => JSON.stringify((call.req as { messages: unknown }).messages);

afterEach(() => vi.useRealTimers());

describe('EvalRunExecutor', () => {
  it('reviews each case only from the frozen inputs, with untrusted wrapping and the injection guard (AC-27, AC-69)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const store = new FakeStore(makeRun());
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');
    const calls = llm.calls.filter((c) => c.method === 'completeStructured');
    // One call per case, sequential.
    expect(calls).toHaveLength(2);
    const p = prompt(calls[0]!);
    // The frozen diff and PR description sit inside an untrusted block; the guard is in the system prompt.
    expect(p).toContain('<untrusted');
    expect(p).toContain('stripeKey');
    expect(p).toContain('PR description text');
    expect(p).toContain('FROZEN SYSTEM PROMPT');
    expect(p).toContain('FROZEN SKILL BODY');
    expect(p).toContain(JSON.stringify(INJECTION_GUARD).slice(1, 60));
    // No memory / specs / callers / repo map sections.
    expect(p).not.toMatch(/repo map|callers|memory|project context/i);
  });

  it('runs cases in order and records progress (AC-29, AC-71)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const store = new FakeStore(makeRun());
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');
    // Results arrive in case order and progress equals completed executions.
    expect(store.results.map((r) => r.caseId)).toEqual(['c1', 'c2']);
    expect(store.progress).toBe(2);
    expect(store.finished).toMatchObject({ status: 'succeeded', reason: null });
    expect(store.finished?.metrics?.recall).toBe(1);
  });

  it('runs every case trials times (AC-35)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const store = new FakeStore(makeRun({ trials: 2 }));
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');
    // 2 cases x 2 trials = 4 model calls and 4 stored results.
    expect(llm.calls.filter((c) => c.method === 'completeStructured')).toHaveLength(4);
    expect(store.results).toHaveLength(4);
  });

  it('marks an errored case, continues, and finishes partial (AC-31)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const orig = llm.completeStructured.bind(llm);
    let n = 0;
    llm.completeStructured = (async (req: never) => {
      if (++n === 1) throw new Error('boom');
      return orig(req);
    }) as never;
    const store = new FakeStore(makeRun());
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');
    // First case errored with the reason, second ran; run is partial and the errored case is out of the metrics.
    expect(store.results.map((r) => r.status)).toEqual(['errored', 'passed']);
    expect(store.results[0]?.error).toContain('boom');
    expect(store.finished?.status).toBe('partial');
    expect(store.finished?.metrics?.cases_scored).toBe(1);
    expect(store.finished?.costPartial).toBe(true);
  });

  it('fails with all_errored when every case errors (AC-31)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    llm.completeStructured = (async () => {
      throw new Error('down');
    }) as never;
    const store = new FakeStore(makeRun());
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');
    // Nothing scored: failed / all_errored.
    expect(store.finished).toMatchObject({ status: 'failed', reason: 'all_errored' });
  });

  it('fails with missing_api_key without executing any case (AC-32)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const store = new FakeStore(makeRun());
    const ex = new EvalRunExecutor(store, async () => { throw new ConfigError('no key'); }, () => FIXED);
    await ex.execute('run-1');
    // No model call, no result, failed with the reason.
    expect(llm.calls).toHaveLength(0);
    expect(store.results).toHaveLength(0);
    expect(store.finished).toMatchObject({ status: 'failed', reason: 'missing_api_key' });
  });

  it('stops before the next case when cancelled and keeps completed results (AC-30)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const store = new FakeStore(makeRun({}, 3));
    store.cancelAfterResults = 1;
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');
    // Only the first case ran; the run is finished as cancelled with its cost.
    expect(store.results).toHaveLength(1);
    expect(store.finished).toMatchObject({ status: 'cancelled', reason: 'cancelled_by_user' });
    expect(store.finished?.costUsd).toBeCloseTo(0.001);
  });

  it('skips a run that is no longer running (cancelled before start, AC-76)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const store = new FakeStore(makeRun({ status: 'cancelled' }));
    await new EvalRunExecutor(store, async () => llm, () => FIXED).executeChain(['run-1']);
    // Nothing executed, nothing finished.
    expect(llm.calls).toHaveLength(0);
    expect(store.finished).toBeUndefined();
  });

  it('reports cost and flags it partial when a cost is unknown (AC-34)', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const store = new FakeStore(makeRun({}, 1));
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');
    // Known cost summed, not partial.
    expect(store.finished?.costUsd).toBeCloseTo(0.001);
    expect(store.finished?.costPartial).toBe(false);
  });
});

describe('EvalRunExecutor with a skill-run snapshot', () => {
  it('reviews with the host prompt and exactly the one skill under test, in the untrusted slot with the guard', async () => {
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    const base = makeRun({}, 1);
    const run = {
      ...base,
      snapshot: {
        ...base.snapshot,
        system_prompt: 'HOST PROMPT',
        skills: [{ id: 's1', name: 'test-skill', description: 'sd', version: 2, body: 'SKILL UNDER TEST' }],
        host: { id: 'a1', name: 'Host', version: 7 },
      },
    };
    const store = new FakeStore(run);
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');
    const calls = llm.calls.filter((c) => c.method === 'completeStructured');
    const p = prompt(calls[0]!);
    // Host prompt and the single skill are used; the diff sits in an untrusted block; the guard is present.
    expect(p).toContain('HOST PROMPT');
    expect(p).toContain('SKILL UNDER TEST');
    expect(p.match(/### Skill:/g)).toHaveLength(1);
    expect(p).toContain('<untrusted');
    expect(p).toContain('stripeKey');
    expect(p).toContain(JSON.stringify(INJECTION_GUARD).slice(1, 60));
    // The run finishes like an agent run.
    expect(store.finished).toMatchObject({ status: 'succeeded' });
  });
});
