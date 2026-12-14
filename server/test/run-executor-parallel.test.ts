import { describe, it, expect, vi } from 'vitest';
import type { Review, RunTrace } from '@devdigest/shared';
import type { Container } from '../src/platform/container.js';
import { ReviewRunExecutor } from '../src/modules/reviews/run-executor.js';
import { MAX_PARALLEL_AGENTS } from '../src/modules/reviews/constants.js';
import { RunBus } from '../src/platform/sse.js';
import { MockLLMProvider, MockGitClient } from '../src/adapters/mocks.js';

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const finding = (id: string, line: number): Review['findings'][number] => ({
  id,
  severity: 'CRITICAL',
  category: 'security',
  title: `Finding ${id}`,
  file: 'src/config.ts',
  start_line: line,
  end_line: line,
  rationale: 'because',
  confidence: 0.9,
  kind: 'finding',
});

const EMPTY_REVIEW: Review = { verdict: 'comment', summary: 'ok', score: 90, findings: [] };

const PULL = { id: 'pr-1', number: 7, base: 'main', headSha: 'h', body: null, title: 't', repoId: 'repo-1', author: 'a' };
const REPO = { id: 'repo-1', owner: 'o', name: 'r', clonePath: '/clones/o/r' };

function agent(i: number) {
  return {
    id: `agent-${i}`,
    name: `Agent ${i}`,
    provider: 'openai',
    model: 'm',
    systemPrompt: 'sys',
    strategy: 'single-pass',
    ciFailOn: 'critical',
    repoIntel: true,
    version: 1,
  };
}

/**
 * Executor wired to fakes at the I/O edges only: repository, LLM (held open
 * until `release()`), git and intent.
 */
function setup(opts: { jobs: number; structured?: Review; failCall?: number; prFilesError?: Error; notStarted?: string[] }) {
  const llm = new MockLLMProvider('openai', { structured: opts.structured ?? EMPTY_REVIEW });
  const original = llm.completeStructured.bind(llm);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let inFlight = 0;
  let maxInFlight = 0;
  let calls = 0;
  llm.completeStructured = (async (req: never) => {
    const n = ++calls;
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await gate;
    inFlight--;
    if (n === opts.failCall) throw new Error('llm down');
    return original(req);
  }) as never;

  const bus = new RunBus();
  const git = new MockGitClient({ diff: DIFF });
  const diffSpy = vi.spyOn(git, 'diff');
  // Diff load fails when git throws and the pr_files fallback throws too.
  if (opts.prFilesError) diffSpy.mockRejectedValue(opts.prFilesError);
  const ensure = vi.fn(async () => {
    throw new Error('no intent');
  });
  const container = {
    config: { promptLog: 'off' },
    runBus: bus,
    secrets: { get: async () => undefined },
    tokenizer: { count: (s: string) => Math.ceil(s.length / 4) },
    git,
    llm: async () => llm,
    contextDocs: { resolveForRun: async () => ({ bodies: [], trace: null, logLines: [] }) },
    prIntent: { ensure },
    repoIntel: {
      getCallerSignatures: async () => [],
      getRepoMap: async () => ({ degraded: true, text: '', tokens: 0, cached: false }),
      getFileRank: async () => [],
    },
  } as unknown as Container;

  const traces = new Map<string, RunTrace>();
  const events: string[] = [];
  const completed: { id: string; status: string; error?: string | null }[] = [];
  const started: string[] = [];
  const repo = {
    markRunStarted: async (id: string) => {
      if (opts.notStarted?.includes(id)) return false;
      started.push(id);
      return true;
    },
    completeAgentRun: async (id: string, v: { status: string; error?: string | null }) => {
      events.push(`complete:${id}`);
      completed.push({ id, status: v.status, error: v.error });
      return true;
    },
    saveRunTrace: async (id: string, t: RunTrace) => {
      events.push(`trace:${id}`);
      traces.set(id, t);
    },
    insertReview: async () => ({ id: 'rev' }),
    insertFindings: async (_: string, f: unknown[]) => f,
    markReviewed: async () => undefined,
    getPrFiles: async () => {
      if (opts.prFilesError) throw opts.prFilesError;
      return [];
    },
  };
  const agents = { linkedSkills: async () => [] };
  const executor = new ReviewRunExecutor(container, repo as never, agents as never);
  const jobs = Array.from({ length: opts.jobs }, (_, i) => ({ agent: agent(i + 1) as never, runId: `run-${i + 1}` }));
  const run = () => executor.executeRuns('ws', PULL as never, REPO as never, jobs);
  return {
    run,
    release,
    bus,
    traces,
    events,
    completed,
    started,
    ensure,
    diffSpy,
    inFlight: () => inFlight,
    maxInFlight: () => maxInFlight,
    llmCalls: () => calls,
  };
}

describe('run-executor parallel', () => {
  it('runs at most MAX_PARALLEL_AGENTS agents at once; the rest wait unstarted', async () => {
    const t = setup({ jobs: 6 });
    const done = t.run();
    await vi.waitFor(() => expect(t.inFlight()).toBe(MAX_PARALLEL_AGENTS));
    // Expect: only 4 runs left the queue while the first 4 hold the slots.
    expect(t.started).toHaveLength(4);
    t.release();
    await done;
    // Expect: the cap was never exceeded and all six ran to the end.
    expect(t.maxInFlight()).toBe(4);
    expect(t.completed.filter((c) => c.status === 'done')).toHaveLength(6);
  });

  it('loads the diff and derives the intent once per request, not per agent', async () => {
    const t = setup({ jobs: 3 });
    t.release();
    await t.run();
    // Expect: shared pre-work happened once for three agents.
    expect(t.diffSpy).toHaveBeenCalledTimes(1);
    expect(t.ensure).toHaveBeenCalledTimes(1);
  });

  it('one failing agent does not stop the others', async () => {
    const t = setup({ jobs: 3, failCall: 2 });
    t.release();
    await t.run();
    // Expect: one failed with its error text, the other two done.
    expect(t.completed.filter((c) => c.status === 'failed')).toEqual([
      expect.objectContaining({ error: 'llm down' }),
    ]);
    expect(t.completed.filter((c) => c.status === 'done')).toHaveLength(2);
  });

  it('a run cancelled while queued never starts and keeps a trace', async () => {
    const t = setup({ jobs: 2, notStarted: ['run-2'] });
    t.release();
    await t.run();
    // Expect: only run-1 reached the LLM; run-2 has a trace but no executor-written end state.
    expect(t.llmCalls()).toBe(1);
    expect(t.traces.get('run-2')?.grounding_gate).toEqual({ reached: false, decisions: [] });
    expect(t.completed.map((c) => c.id)).toEqual(['run-1']);
    expect(t.bus.isComplete('run-2')).toBe(true);
  });

  it('a running agent cancelled through the bus ends cancelled and persists no review', async () => {
    const t = setup({ jobs: 1 });
    const done = t.run();
    await vi.waitFor(() => expect(t.inFlight()).toBe(1));
    // Same sequence as ReviewService.cancelRun: cancel, then complete (clears the flag).
    t.bus.cancel('run-1');
    t.bus.complete('run-1');
    t.release();
    await done;
    // Expect: the executor still treats it as cancelled.
    expect(t.completed).toEqual([expect.objectContaining({ id: 'run-1', status: 'cancelled' })]);
  });

  it('a failed shared diff load fails every run with the same message and a trace each', async () => {
    const t = setup({ jobs: 3, prFilesError: new Error('disk gone') });
    t.release();
    await t.run();
    // Expect: no LLM call, three failed runs with one message, three traces.
    expect(t.llmCalls()).toBe(0);
    expect(new Set(t.completed.map((c) => c.error))).toEqual(new Set(['Failed to load PR diff: disk gone']));
    expect(t.completed.every((c) => c.status === 'failed')).toBe(true);
    expect(t.traces.size).toBe(3);
  });

  it('records the grounding gate decisions, matching the grounding summary', async () => {
    const t = setup({ jobs: 1, structured: { ...EMPTY_REVIEW, findings: [finding('a', 11), finding('b', 999)] } });
    t.release();
    await t.run();
    const trace = t.traces.get('run-1')!;
    // Expect: one kept and one dropped with a reason, counts equal to "1/2 passed".
    expect(trace.stats.grounding).toBe('1/2 passed');
    expect(trace.grounding_gate?.reached).toBe(true);
    expect(trace.grounding_gate?.decisions.map((d) => d.status)).toEqual(['kept', 'dropped']);
    expect(trace.grounding_gate?.decisions[1]?.reason).toEqual(expect.any(String));
  });

  it('saves the trace before marking a run ended', async () => {
    const t = setup({ jobs: 2 });
    t.release();
    await t.run();
    // Expect: for every run the trace write precedes the end-state write.
    for (const id of ['run-1', 'run-2']) {
      expect(t.events.indexOf(`trace:${id}`)).toBeLessThan(t.events.indexOf(`complete:${id}`));
    }
  });
});
