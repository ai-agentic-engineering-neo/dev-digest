/**
 * The intent step of a review run: the slot reaches the prompt and the trace,
 * and a missing intent never fails a run. Fakes only.
 */
import { describe, it, expect, vi } from 'vitest';
import type { Review, RunTrace } from '@devdigest/shared';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { RunBus } from '../src/platform/sse.js';
import { RunSkills } from '../src/modules/reviews/application/run-skills.js';
import type {
  ReviewIntent,
  ReviewIntentContext,
} from '../src/modules/reviews/application/ports.js';
import { ReviewRunExecutor } from '../src/modules/reviews/run-executor.js';
import type { ReviewsRuntime } from '../src/modules/reviews/runtime.js';

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "x",
   redisUrl: x,`;

const REVIEW: Review = { verdict: 'approve', summary: 'ok', score: 90, findings: [] };

const CONTEXT: ReviewIntentContext = {
  slot: 'Intent: rate limit the API\nConfidence: medium',
  outcome: 'computed',
  confidence: 'medium',
  sourcesUsed: ['description'],
  missing: ['doc plan.md (not_found)'],
  provider: 'openrouter',
  model: 'deepseek/deepseek-v4-flash',
  tokensIn: 1234,
  tokensOut: 150,
  costUsd: 0.0003,
};

async function execute(
  forReview: ReviewIntent['forReview'] | undefined,
  agentCount = 1,
  /** null leaves the executor on its default deadline. */
  intentDeadlineMs: number | null = 20,
) {
  const statuses: string[] = [];
  const traces: RunTrace[] = [];
  const warnings: unknown[] = [];
  const calls: Parameters<ReviewIntent['forReview']>[] = [];
  const llm = new MockLLMProvider('openai', { structured: REVIEW });
  const runBus = new RunBus();
  const agents = {
    listEnabled: async () => [],
    getById: async () => undefined,
    promptSkillsFor: async () => [],
  };
  const repo = {
    insertReview: async () => ({ id: 'review-1' }),
    insertFindings: async () => [],
    markReviewed: async () => undefined,
    completeAgentRun: async (_id: string, v: { status: string }) => void statuses.push(v.status),
    saveRunTrace: async (_id: string, trace: RunTrace) => void traces.push(trace),
  };
  const executor = new ReviewRunExecutor(
    { runBus, git: new MockGitClient({ diff: DIFF }), llm: async () => llm } as unknown as ReviewsRuntime,
    repo as unknown as ConstructorParameters<typeof ReviewRunExecutor>[1],
    agents,
    {
      getCallerSignatures: async () => [],
      getRepoMap: async () => ({ text: '', tokens: 0, cached: false }),
      getFileRank: async () => [],
    },
    new RunSkills({
      agents,
      tokenizer: { count: (text) => text.length },
      runs: { record: async () => undefined },
    }),
    {
      ...(forReview
        ? {
            intent: {
              forReview: (...args: Parameters<ReviewIntent['forReview']>) => {
                calls.push(args);
                return forReview(...args);
              },
            },
          }
        : {}),
      ...(intentDeadlineMs === null ? {} : { intentDeadlineMs }),
    },
  );
  const jobs = Array.from({ length: agentCount }, (_, i) => ({
    runId: `run-${i + 1}`,
    agent: {
      id: `agent-${i + 1}`,
      name: `A${i + 1}`,
      provider: 'openai',
      model: 'm',
      systemPrompt: 's',
      strategy: 'single-pass',
      ciFailOn: 'critical',
      repoIntel: false,
      version: 1,
    } as never,
  }));
  const noop = () => undefined;
  await executor.executeRuns(
    'ws-1',
    { id: 'pr-1', repoId: 'r-1', number: 1, title: 't', base: 'main', headSha: 'abc', body: null } as never,
    { owner: 'acme', name: 'api' } as never,
    jobs,
    { info: noop, debug: noop, error: noop, warn: (obj, msg) => void warnings.push([obj, msg]) },
  );
  const prompts = llm.calls
    .filter((c) => c.method === 'completeStructured')
    .map((c) => (c.req as { messages: { content: string }[] }).messages[1]!.content);
  const events = jobs.flatMap((j) => runBus.buffer(j.runId));
  return { statuses, traces, prompts, events, calls, warnings };
}

describe('review run with intent', () => {
  it('puts the slot into the prompt and the trace, and logs the cost', async () => {
    const t = await execute(async () => CONTEXT);

    expect(t.prompts[0]).toContain('<untrusted source="derived-intent">');
    expect(t.prompts[0]).toContain('Intent: rate limit the API');
    expect(t.traces[0]!.prompt_assembly.intent).toBe(CONTEXT.slot);
    expect(t.traces[0]!.log.map((l) => l.msg)).toEqual(
      expect.arrayContaining([
        'Deriving PR intent…',
        'Intent computed via openrouter/deepseek/deepseek-v4-flash · 1.2k→150 tok · $0.0003 · ' +
          'missing: doc plan.md (not_found)',
      ]),
    );
  });

  it('logs what a reused intent rests on', async () => {
    const t = await execute(async () => ({ ...CONTEXT, outcome: 'reused' }));
    expect(t.events.map((e) => e.msg)).toContain(
      'Intent reused (medium; sources: description; missing: doc plan.md (not_found))',
    );
  });

  it('asks once for two agents, with the files of the diff', async () => {
    const t = await execute(async () => CONTEXT, 2);

    expect(t.calls).toHaveLength(1);
    expect(t.calls[0]![2].changedFiles).toEqual([
      {
        path: 'src/config.ts',
        additions: 1,
        deletions: 0,
        patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "x",\n   redisUrl: x,',
      },
    ]);
    expect(t.prompts).toHaveLength(2);
    for (const prompt of t.prompts) expect(prompt).toContain('## Stated intent');
  });

  it.each([
    [
      'throws',
      async () => {
        throw new Error('boom');
      },
      'Intent skipped: unexpected error',
    ],
    [
      'hangs past the deadline',
      () => new Promise<null>(() => undefined),
      'Intent skipped: Operation timed out after 20ms',
    ],
    [
      'skips',
      async (_ws: string, _pr: string, opts: { onSkip?: (reason: string) => void }) => {
        opts.onSkip?.('OPENROUTER_API_KEY is not configured');
        return null;
      },
      'Intent skipped: OPENROUTER_API_KEY is not configured',
    ],
  ] as [string, ReviewIntent['forReview'], string][])(
    'finishes the run when the intent facade %s',
    async (_name, forReview, line) => {
      const t = await execute(forReview);

      expect(t.statuses).toEqual(['done']);
      expect(t.events.filter((e) => e.kind === 'error')).toEqual([]);
      expect(t.events.find((e) => e.msg === line)?.kind).toBe('info');
      expect(t.prompts[0]).not.toContain('## Stated intent');
      expect(t.traces[0]!.prompt_assembly.intent).toBeNull();
    },
  );

  it.each([
    [
      'a throwing facade',
      async () => {
        throw new TypeError('quoted AUTHOR-MARKER');
      },
      'TypeError',
    ],
    [
      'a hanging facade',
      () => new Promise<null>(() => undefined),
      'Operation timed out after 20ms',
    ],
  ] as [string, ReviewIntent['forReview'], string][])(
    'warns about %s without quoting author content',
    async (_name, forReview, reason) => {
      const t = await execute(forReview);

      expect(t.warnings).toContainEqual([{ prId: 'pr-1', reason }, 'intent: skipped']);
      expect(JSON.stringify([t.warnings, t.events, t.traces])).not.toContain('AUTHOR-MARKER');
    },
  );

  it('gives the intent 45 seconds by default', async () => {
    vi.useFakeTimers();
    try {
      let asked = false;
      let settled = false;
      const run = execute(
        () => {
          asked = true;
          return new Promise<null>(() => undefined);
        },
        1,
        null,
      ).then((t) => {
        settled = true;
        return t;
      });
      await vi.waitFor(() => expect(asked).toBe(true));

      await vi.advanceTimersByTimeAsync(44_000);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);

      const t = await run;
      expect(t.statuses).toEqual(['done']);
      expect(t.events.map((e) => e.msg)).toContain(
        'Intent skipped: Operation timed out after 45000ms',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs without the step when no intent port is wired', async () => {
    const t = await execute(undefined);
    expect(t.statuses).toEqual(['done']);
    expect(t.events.some((e) => e.msg.startsWith('Deriving'))).toBe(false);
  });
});
