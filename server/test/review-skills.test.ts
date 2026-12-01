import { describe, it, expect } from 'vitest';
import type { Review, RunTrace } from '@devdigest/shared';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { RunBus } from '../src/platform/sse.js';
import { PromptSkillsFor } from '../src/modules/agents/application/skill-links.js';
import { RunSkills } from '../src/modules/reviews/application/run-skills.js';
import type { UsedSkill } from '../src/modules/reviews/application/ports.js';
import { formatSkillBlock } from '../src/modules/reviews/domain/skill-block.js';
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

/** Linked skills in link order; `b` is disabled globally. */
const LINKED = [
  { id: 'c', version: 2, name: 'third-first', type: 'rubric', description: 'Flag C', body: 'Body C', enabled: true },
  { id: 'b', version: 1, name: 'disabled-one', type: 'custom', description: 'Flag B', body: 'Body B', enabled: false },
  { id: 'a', version: 5, name: 'then-a', type: 'security', description: '', body: 'Body A', enabled: true },
];

describe('formatSkillBlock', () => {
  it('renders heading, quoted description and body', () => {
    expect(
      formatSkillBlock({ name: 'n', type: 'rubric', description: 'Flag X when Y', body: '# B\ntext' }),
    ).toBe('### n (rubric)\n> Flag X when Y\n\n# B\ntext');
  });

  it('quotes every description line and omits an empty one', () => {
    expect(formatSkillBlock({ name: 'n', type: 'custom', description: 'a\nb', body: 'B' })).toBe(
      '### n (custom)\n> a\n> b\n\nB',
    );
    expect(formatSkillBlock({ name: 'n', type: 'custom', description: ' ', body: 'B' })).toBe(
      '### n (custom)\n\nB',
    );
  });
});

async function execute(opts: { linked: typeof LINKED; failLlm?: boolean }) {
  const events: string[] = [];
  const recorded: { workspaceId: string; runId: string; used: UsedSkill[] }[] = [];
  const traces: RunTrace[] = [];
  const llm = new MockLLMProvider('openai', { structured: opts.failLlm ? {} : REVIEW });
  const runBus = new RunBus();

  const promptSkills = new PromptSkillsFor({
    skills: {
      countByAgent: async () => new Map(),
      linkedSkills: async (workspaceId, agentId) =>
        workspaceId === 'ws-1' && agentId === 'agent-1' ? opts.linked : [],
    },
  });
  const agents = {
    listEnabled: async () => [],
    getById: async () => undefined,
    promptSkillsFor: (workspaceId: string, agentId: string) =>
      promptSkills.execute(workspaceId, agentId),
  };
  const runSkills = new RunSkills({
    agents,
    tokenizer: { count: (text) => text.length },
    runs: {
      record: async (workspaceId, runId, used) => {
        events.push('record');
        recorded.push({ workspaceId, runId, used });
      },
    },
  });
  const repo = {
    insertReview: async () => ({ id: 'review-1' }),
    insertFindings: async () => [],
    markReviewed: async () => undefined,
    completeAgentRun: async (_id: string, v: { status: string }) => void events.push(v.status),
    saveRunTrace: async (_id: string, trace: RunTrace) => void traces.push(trace),
  };
  const executor = new ReviewRunExecutor(
    { runBus, git: new MockGitClient({ diff: DIFF }), llm: async () => llm } as unknown as ReviewsRuntime,
    repo as unknown as ConstructorParameters<typeof ReviewRunExecutor>[1],
    agents as unknown as ConstructorParameters<typeof ReviewRunExecutor>[2],
    {
      getCallerSignatures: async () => [],
      getRepoMap: async () => ({ text: '', tokens: 0, cached: false }),
      getFileRank: async () => [],
    },
    runSkills,
  );
  await executor.executeRuns(
    'ws-1',
    { id: 'pr-1', repoId: 'r-1', number: 1, title: 't', base: 'main', headSha: 'abc', body: null } as never,
    { owner: 'acme', name: 'api' } as never,
    [
      {
        runId: 'run-1',
        agent: {
          id: 'agent-1',
          name: 'A',
          provider: 'openai',
          model: 'm',
          systemPrompt: 's',
          strategy: 'single-pass',
          ciFailOn: 'critical',
          repoIntel: false,
          version: 1,
        } as never,
      },
    ],
  );
  const request = llm.calls.find((c) => c.method === 'completeStructured')?.req as {
    messages: { role: string; content: string }[];
  };
  return { events, recorded, trace: traces[0]!, user: request.messages[1]!.content };
}

describe('review run with skills', () => {
  const blocks = ['### third-first (rubric)\n> Flag C\n\nBody C', '### then-a (security)\n\nBody A'];

  it('sends linked + enabled skills in order, records them and traces the tokens', async () => {
    const { events, recorded, trace, user } = await execute({ linked: LINKED });
    const joined = blocks.join('\n\n');

    expect(user).toContain(`## Skills / rules\n${joined}`);
    expect(user).not.toContain('Body B');
    expect(recorded).toEqual([
      {
        workspaceId: 'ws-1',
        runId: 'run-1',
        used: [
          { skillId: 'c', version: 2, order: 0 },
          { skillId: 'a', version: 5, order: 1 },
        ],
      },
    ]);
    expect(events).toEqual(['record', 'done']);
    expect(trace.prompt_assembly.skills).toBe(joined);
    expect(trace.prompt_assembly.skills_tokens).toBe(joined.length);
    expect(trace.config.skills).toEqual(['third-first', 'then-a']);
    expect(trace.log.map((l) => l.msg)).toContain(`skills: 2 blocks · ~${joined.length} tokens`);
  });

  it('leaves the prompt unchanged when the agent has no enabled skill', async () => {
    const { recorded, trace, user } = await execute({ linked: [LINKED[1]!] });
    expect(user).not.toContain('## Skills / rules');
    expect(recorded).toEqual([]);
    expect(trace.prompt_assembly.skills_tokens).toBeNull();
    expect(trace.log.some((l) => l.msg.startsWith('skills:'))).toBe(false);
  });

  it('does not record skills for a failed run', async () => {
    const { events, recorded, trace } = await execute({ linked: LINKED, failLlm: true });
    expect(events).toEqual(['failed']);
    expect(recorded).toEqual([]);
    expect(trace.prompt_assembly.skills_tokens).toBeNull();
  });
});
