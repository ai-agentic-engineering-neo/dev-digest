/**
 * M3 intent in a review run, against in-memory ports and MockLLMProvider: the
 * intent step runs once for N agents, every agent's prompt and trace carry the
 * same intent block, and a failing intent step never fails the run.
 */
import { describe, it, expect } from 'vitest';
import type { Agent, PrIntentRecord, Review, RunTrace, StructuredRequest } from '@devdigest/shared';
import { ReviewService } from '../src/modules/reviews/service.js';
import type { IntentSource, ReviewStore } from '../src/modules/reviews/ports.js';
import { RunBus } from '../src/platform/sse.js';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { parseUnifiedDiff } from '../src/adapters/git/diff-parser.js';

const DIFF = `diff --git a/src/api/users.ts b/src/api/users.ts
--- a/src/api/users.ts
+++ b/src/api/users.ts
@@ -1,2 +1,3 @@
 export const a = 1;
+export const b = 2;
 export const c = 3;`;

const REVIEW: Review = { verdict: 'approve', summary: 'Fine.', score: 100, findings: [] };

const agent = (id: string): Agent => ({
  id,
  name: `Agent ${id}`,
  description: '',
  provider: 'openai',
  model: 'gpt-4.1',
  system_prompt: 'review',
  enabled: true,
  version: 1,
  strategy: 'single-pass',
  ci_fail_on: 'critical',
  repo_intel: false,
  skill_count: 0,
});

const RECORD: PrIntentRecord = {
  pr_id: 'pr-1',
  intent: 'Add a users field.',
  in_scope: ['users.ts'],
  out_of_scope: ['auth'],
  status: 'ready',
  change_type: 'feature',
  confidence: 'explicit',
  sources: [{ kind: 'doc', label: 'docs/x.md', url: null, ref: 'abc', fetched: true, chars: 5, note: null }],
  input_hash: 'h',
  head_sha: 'abc',
  provider: 'openrouter',
  model: 'openai/gpt-4.1-mini',
  tokens_in: 100,
  tokens_out: 20,
  cost_usd: 0.0004,
  total_cost_usd: 0.0004,
  error: null,
  risk_areas: [
    { kind: 'security', label: 'Auth surface touched', paths: ['src/auth.ts'] },
    { kind: 'dependency', label: 'New dependency: ioredis', paths: ['package.json'] },
  ],
  created_at: '2026-01-01T00:00:00.000Z',
};

function setup(intent: IntentSource, agents: Agent[]) {
  const traces = new Map<string, RunTrace>();
  let pending = agents.length;
  let resolveDone!: () => void;
  const done = new Promise<void>((r) => (resolveDone = r));
  const finish = () => {
    if (--pending === 0) resolveDone();
  };
  let n = 0;
  const store = {
    activeRunsForPull: async () => [],
    createAgentRun: async () => `run-${++n}`,
    completeAgentRun: async () => undefined,
    saveReviewOutcome: async (o: { runId: string; trace: RunTrace }) => {
      traces.set(o.runId, o.trace);
      finish();
      return { reviewId: `review-${o.runId}` };
    },
    saveRunTrace: async (runId: string, trace: RunTrace) => {
      traces.set(runId, trace);
      finish();
    },
  } as unknown as ReviewStore;
  const pull = {
    id: 'pr-1',
    repoId: 'repo-1',
    number: 483,
    title: 'Add field',
    author: 'dev',
    branch: 'feat/x',
    base: 'main',
    headSha: 'abc',
    body: null,
  };
  const llm = new MockLLMProvider('openai', { structured: REVIEW });
  const service = new ReviewService({
    store,
    pulls: { getById: async () => pull, filesAndCommits: async () => ({ files: [] }), markReviewed: async () => undefined },
    repos: { getById: async () => ({ owner: 'acme', name: 'api' }) },
    agents: { listEnabled: async () => agents, getById: async (_w: string, id: string) => agents.find((a) => a.id === id) },
    llm: async () => llm,
    git: { diff: async () => parseUnifiedDiff(DIFF) },
    parseDiff: parseUnifiedDiff,
    repoIntel: {} as never,
    events: new RunBus(),
    skills: { effectiveSkills: async () => [] },
    tokens: { count: (s: string) => s.length },
    agentContext: { contextPaths: async () => [] },
    skillContext: { contextPathsForSkills: async () => new Map() },
    projectContext: { readForRun: async () => ({ cloned: true, commit: null, docs: [] }) },
    intent,
  });
  const run = async () => {
    await service.runReview('ws-1', pull.id, agents);
    await done;
    const prompts = llm.calls
      .filter((c) => c.method === 'completeStructured')
      .map((c) => (c.req as StructuredRequest<unknown>).messages.map((m) => m.content).join('\n'));
    return { traces: [...traces.values()], prompts };
  };
  return { run };
}

describe('review run with an intent', () => {
  it('derives the intent once and gives every agent the same block and trace', async () => {
    let calls = 0;
    const { run } = setup(async () => {
      calls++;
      return { record: RECORD, cached: true, note: '' };
    }, [agent('a1'), agent('a2')]);
    const { traces, prompts } = await run();

    expect(calls).toBe(1);
    expect(prompts).toHaveLength(2);
    for (const p of prompts) {
      expect(p).toContain('<untrusted source="pr-intent">');
      expect(p).toContain('Intent: Add a users field.');
      const fenced = p.match(/<untrusted source="pr-intent">\n([\s\S]*?)\n<\/untrusted>/)![1]!;
      expect(fenced).toContain('Risk areas:\n- security: Auth surface touched\n- dependency: New dependency: ioredis');
      expect(fenced).not.toContain('src/auth.ts');
    }
    expect(traces).toHaveLength(2);
    for (const t of traces) {
      expect(t.intent).toMatchObject({ status: 'used', cached: true, confidence: 'explicit', sources_used: ['doc'] });
      expect(t.prompt_assembly.intent).toContain('PR intent (derived, unverified)');
      expect(t.log.map((l) => l.msg)).toContain('intent: cached (explicit, feature)');
    }
  });

  it('completes the run without an intent block when the source throws', async () => {
    const { run } = setup(async () => {
      throw new Error('intent store down');
    }, [agent('a1')]);
    const { traces, prompts } = await run();

    expect(prompts[0]).not.toContain('pr-intent');
    expect(traces[0]!.prompt_assembly.intent).toBeNull();
    expect(traces[0]!.intent).toMatchObject({ status: 'absent', note: 'intent store down' });
    expect(traces[0]!.log.map((l) => l.msg).join('\n')).toContain(
      'intent: skipped — intent store down; reviewing without intent',
    );
  });

  it('a failed record is reported but contributes no block', async () => {
    const failed: PrIntentRecord = { ...RECORD, status: 'failed', intent: '', error: 'schema invalid' };
    const { run } = setup(async () => ({ record: failed, cached: false, note: 'schema invalid' }), [agent('a1')]);
    const { traces, prompts } = await run();
    expect(prompts[0]).not.toContain('pr-intent');
    expect(traces[0]!.intent).toMatchObject({ status: 'failed', note: 'schema invalid' });
  });
});
