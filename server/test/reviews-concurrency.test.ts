/**
 * Review fan-out (M7): at most REVIEW_CONCURRENCY agents' LLM calls in flight per
 * launch, the next one starts as soon as one ends, one failing agent never stops
 * the others, and a run cancelled while queued is skipped with its flag cleared.
 */
import { describe, it, expect } from 'vitest';
import type { Agent, LLMProvider, Review, StructuredRequest, StructuredResult } from '@devdigest/shared';
import { ReviewService } from '../src/modules/reviews/service.js';
import { runWithLimit } from '../src/modules/reviews/domain.js';
import type { ReviewOutcome, ReviewPull, ReviewStore, RunCompletion } from '../src/modules/reviews/ports.js';
import { RunBus } from '../src/platform/sse.js';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const REVIEW: Review = { verdict: 'comment', summary: 'ok', score: 90, findings: [] };

const pull: ReviewPull = {
  id: 'pr-1',
  repoId: 'repo-1',
  number: 7,
  title: 'Add config',
  author: 'octocat',
  branch: 'feat/x',
  base: 'main',
  headSha: 'abc123',
  body: null,
};

function makeAgent(n: number): Agent {
  return {
    id: `agent-${n}`,
    name: `Agent ${n}`,
    description: '',
    provider: 'openai',
    model: 'gpt-4.1',
    system_prompt: 'x',
    enabled: true,
    version: 1,
    strategy: 'single-pass',
    ci_fail_on: 'critical',
    repo_intel: false,
    skill_count: 0,
  };
}

const tick = () => new Promise((r) => setTimeout(r, 0));
async function until(cond: () => boolean) {
  for (let i = 0; i < 200 && !cond(); i++) await tick();
  expect(cond()).toBe(true);
}

/** An LLM that holds every call until released; `failOn` makes a call throw once released. */
class BlockingLLM implements Partial<LLMProvider> {
  readonly id = 'openai' as const;
  calls = 0;
  private waiters: (() => void)[] = [];
  constructor(private failOn = new Set<number>()) {}
  releaseOne() {
    this.waiters.shift()?.();
  }
  releaseAll() {
    while (this.waiters.length) this.releaseOne();
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const n = ++this.calls;
    await new Promise<void>((r) => this.waiters.push(r));
    if (this.failOn.has(n)) throw new Error('boom');
    return {
      data: req.schema.parse(REVIEW),
      model: req.model,
      tokensIn: 1,
      tokensOut: 1,
      costUsd: 0.001,
      raw: '{}',
      attempts: 1,
    };
  }
}

function setup(llm: BlockingLLM) {
  const runs = new Map<string, { status: string; error?: string | null }>();
  const store: ReviewStore = {
    createAgentRun: async () => {
      const id = `run-${runs.size + 1}`;
      runs.set(id, { status: 'running' });
      return id;
    },
    getRunStatus: async (_ws, runId) => {
      const run = runs.get(runId);
      return run && { status: run.status };
    },
    cancelRunIfRunning: async (runId) => {
      const run = runs.get(runId);
      if (run?.status !== 'running') return false;
      run.status = 'cancelled';
      return true;
    },
    completeAgentRun: async (runId, values: RunCompletion) => {
      const run = runs.get(runId);
      if (run?.status === 'running') Object.assign(run, { status: values.status, error: values.error });
    },
    saveReviewOutcome: async (outcome: ReviewOutcome) => {
      const run = runs.get(outcome.runId);
      if (run?.status !== 'running') return null;
      run.status = 'done';
      return { reviewId: `review-${outcome.runId}` };
    },
    saveRunTrace: async () => undefined,
    getRunTrace: async () => undefined,
    reviewsForPull: async () => [],
    deleteReview: async () => false,
    findingWorkspace: async () => undefined,
    setFindingAccepted: async () => undefined,
    setFindingDismissed: async () => undefined,
    activeRunsForPull: async () => [],
    listRunsForPull: async () => [],
    deleteAgentRun: async () => false,
  };
  const bus = new RunBus();
  const service = new ReviewService({
    store,
    pulls: {
      getById: async () => pull,
      filesAndCommits: async () => ({ files: [] }),
      markReviewed: async () => undefined,
    },
    repos: { getById: async () => ({ owner: 'acme', name: 'widgets' }) },
    agents: { listEnabled: async () => [], getById: async () => undefined },
    llm: async () => llm as unknown as LLMProvider,
    git: { diff: async () => parseUnifiedDiff(DIFF) },
    parseDiff: parseUnifiedDiff,
    repoIntel: {
      getCallerSignatures: async () => [],
      getRepoMap: async () => ({ text: '', tokens: 0, cached: false, degraded: true }),
      getFileRank: async () => [],
    } as never,
    events: bus,
    skills: { effectiveSkills: async () => [] },
    tokens: { count: (s: string) => Math.ceil(s.length / 4) },
    agentContext: { contextPaths: async () => [] },
    skillContext: { contextPathsForSkills: async () => new Map() },
    projectContext: { readForRun: async () => ({ cloned: true, commit: null, docs: [] }) },
  });
  return { service, runs, bus };
}

describe('runWithLimit', () => {
  it('starts items in order and never exceeds the limit', async () => {
    const started: number[] = [];
    let inFlight = 0;
    let max = 0;
    await runWithLimit([1, 2, 3, 4, 5], 2, async (n) => {
      started.push(n);
      inFlight++;
      max = Math.max(max, inFlight);
      await tick();
      inFlight--;
    });
    expect(started).toEqual([1, 2, 3, 4, 5]);
    expect(max).toBe(2);
  });

  it('a rejected worker does not stop the rest and the call never rejects', async () => {
    const done: number[] = [];
    await runWithLimit([1, 2, 3], 2, async (n) => {
      if (n === 2) throw new Error('x');
      done.push(n);
    });
    expect(done).toEqual([1, 3]);
  });
});

describe('ReviewService fan-out', () => {
  it('keeps 4 calls in flight and starts the 5th after one release', async () => {
    const llm = new BlockingLLM();
    const { service, runs } = setup(llm);
    await service.runReview('ws-1', pull.id, [1, 2, 3, 4, 5, 6].map(makeAgent));

    await until(() => llm.calls === 4);
    await tick();
    expect(llm.calls).toBe(4);

    llm.releaseOne();
    await until(() => llm.calls === 5);

    llm.releaseAll();
    await until(() => llm.calls === 6);
    llm.releaseAll();
    await until(() => [...runs.values()].every((r) => r.status === 'done'));
  });

  it('a failing agent does not stop the others', async () => {
    const llm = new BlockingLLM(new Set([2]));
    const { service, runs } = setup(llm);
    await service.runReview('ws-1', pull.id, [1, 2, 3].map(makeAgent));
    await until(() => llm.calls === 3);
    llm.releaseAll();
    await until(() => [...runs.values()].every((r) => r.status !== 'running'));

    expect(runs.get('run-1')?.status).toBe('done');
    expect(runs.get('run-2')?.status).toBe('failed');
    expect(runs.get('run-2')?.error).toContain('boom');
    expect(runs.get('run-3')?.status).toBe('done');
  });

  it('a queued run cancelled before its turn makes no LLM call and clears its flag', async () => {
    const llm = new BlockingLLM();
    const { service, runs, bus } = setup(llm);
    await service.runReview('ws-1', pull.id, [1, 2, 3, 4, 5].map(makeAgent));
    await until(() => llm.calls === 4);

    await service.cancelRun('run-5');
    llm.releaseAll();
    await until(() => [1, 2, 3, 4].every((n) => runs.get(`run-${n}`)?.status === 'done'));
    await until(() => !bus.isCancelled('run-5'));
    await tick();

    expect(llm.calls).toBe(4);
    expect(runs.get('run-5')?.status).toBe('cancelled');
  });
});
