/**
 * M5 project context in a review run, against in-memory ports and
 * MockLLMProvider: agent documents then skill documents are read in order,
 * budgeted, injected, and traced; a refused read or no clone never fails the run.
 */
import { describe, it, expect } from 'vitest';
import type { Agent, Review, RunTrace, StructuredRequest } from '@devdigest/shared';
import { ReviewService } from '../src/modules/reviews/service.js';
import type { ReviewStore } from '../src/modules/reviews/ports.js';
import type { EffectiveSkill } from '../src/modules/skills/index.js';
import type { ContextRunRead } from '../src/modules/project-context/index.js';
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

const agent: Agent = {
  id: 'agent-1',
  name: 'Tests',
  description: '',
  provider: 'openai',
  model: 'gpt-4.1',
  system_prompt: 'review tests',
  enabled: true,
  version: 1,
  strategy: 'single-pass',
  ci_fail_on: 'critical',
  repo_intel: false,
  skill_count: 1,
};

const EFFECTIVE: EffectiveSkill = {
  id: 'skill-1',
  name: 'branch-coverage-check',
  description: 'Flag new branches that no test exercises.',
  type: 'custom',
  body: 'For every new if/else, check a test covers both sides.',
  version: 3,
};

const SKILL: EffectiveSkill = {
  id: 'skill-1',
  name: 'Skill X',
  description: 'd',
  type: 'custom',
  body: 'b',
  version: 1,
};

interface Opts {
  agentPaths?: string[];
  skillPaths?: string[];
  read?: ContextRunRead;
}

function setup({ agentPaths = [], skillPaths = [], read }: Opts) {
  const traces = new Map<string, RunTrace>();
  let resolveDone!: () => void;
  const done = new Promise<void>((r) => (resolveDone = r));
  const store = {
    activeRunsForPull: async () => [],
    createAgentRun: async () => 'run-1',
    completeAgentRun: async () => undefined,
    saveReviewOutcome: async (o: { runId: string; trace: RunTrace }) => {
      traces.set(o.runId, o.trace);
      resolveDone();
      return { reviewId: 'review-1' };
    },
    saveRunTrace: async (runId: string, trace: RunTrace) => {
      traces.set(runId, trace);
      resolveDone();
    },
  } as unknown as ReviewStore;
  const pull = {
    id: 'pr-1',
    repoId: 'repo-1',
    number: 483,
    title: 'Add refunds endpoint',
    author: 'dev',
    branch: 'feat/x',
    base: 'main',
    headSha: 'abc',
    body: null,
  };
  const llm = new MockLLMProvider('openai', { structured: REVIEW });
  const readCalls: string[][] = [];
  const service = new ReviewService({
    store,
    pulls: {
      getById: async () => pull,
      filesAndCommits: async () => ({ files: [] }),
      markReviewed: async () => undefined,
    },
    repos: { getById: async () => ({ owner: 'acme', name: 'payments-api' }) },
    agents: { listEnabled: async () => [agent], getById: async () => agent },
    llm: async () => llm,
    git: { diff: async () => parseUnifiedDiff(DIFF) },
    parseDiff: parseUnifiedDiff,
    repoIntel: {} as never,
    events: new RunBus(),
    skills: { effectiveSkills: async () => (skillPaths.length > 0 ? [SKILL] : []) },
    tokens: { count: (s) => s.length },
    agentContext: { contextPaths: async () => agentPaths },
    skillContext: {
      contextPathsForSkills: async () => new Map(skillPaths.length > 0 ? [[SKILL.id, skillPaths]] : []),
    },
    projectContext: {
      readForRun: async (_ws, _repo, paths) => {
        readCalls.push([...paths]);
        return read ?? { cloned: true, commit: 'abc123', docs: paths.map((path) => ({ path, content: `# ${path}` })) };
      },
    },
  });
  const run = async () => {
    await service.runReview('ws-1', pull.id, [agent]);
    await done;
    const trace = traces.get('run-1')!;
    const req = llm.calls.find((c) => c.method === 'completeStructured')!.req as StructuredRequest<unknown>;
    const user = req.messages.map((m) => m.content).join('\n');
    return {
      trace,
      user,
      log: trace.log.map((l) => l.msg),
      llmCalls: llm.calls.filter((c) => c.method === 'completeStructured').length,
    };
  };
  return { run, readCalls };
}

describe('review run with project context', () => {
  it('reads agent then skill documents in order and traces entries and the commit', async () => {
    const { run } = setup({ agentPaths: ['a.md', 'b.md'], skillPaths: ['b.md', 'c.md'] });
    const { trace, user } = await run();

    for (const p of ['a.md', 'b.md', 'c.md']) expect(user).toContain(`# ${p}`);
    expect(user.indexOf('# a.md')).toBeLessThan(user.indexOf('# b.md'));
    expect(user.indexOf('# b.md')).toBeLessThan(user.indexOf('# c.md'));
    expect(trace.specs_read).toEqual([
      { path: 'a.md', source: 'agent', tokens: 6, status: 'read' },
      { path: 'b.md', source: 'agent', tokens: 6, status: 'read' },
      { path: 'c.md', source: 'Skill X', tokens: 6, status: 'read' },
    ]);
    expect(trace.context_commit).toBe('abc123');
  });

  it('marks a document the reader refused as missing and still finishes the run', async () => {
    const { run } = setup({
      agentPaths: ['a.md', 'gone.md'],
      read: {
        cloned: true,
        commit: 'abc123',
        docs: [
          { path: 'a.md', content: '# a' },
          { path: 'gone.md', content: null },
        ],
      },
    });
    const { trace } = await run();
    expect(trace.specs_read?.map((e) => (typeof e === 'string' ? e : e.status))).toEqual(['read', 'missing']);
  });

  it('with no clone marks every entry no_clone, records no commit and finishes the run', async () => {
    const { run } = setup({
      agentPaths: ['a.md'],
      read: { cloned: false, commit: null, docs: [{ path: 'a.md', content: null }] },
    });
    const { trace, user } = await run();
    expect(trace.specs_read).toEqual([{ path: 'a.md', source: 'agent', tokens: 0, status: 'no_clone' }]);
    expect(trace.context_commit).toBeNull();
    expect(user).not.toContain('## Project context');
  });

  it('logs the read count, tokens and what was left out', async () => {
    const { run } = setup({
      agentPaths: ['a.md', 'b.md', 'c.md'],
      read: {
        cloned: true,
        commit: 'abc123',
        docs: [
          { path: 'a.md', content: 'a'.repeat(100) },
          { path: 'b.md', content: 'b'.repeat(217) },
          { path: 'c.md', content: null },
        ],
      },
    });
    const { log } = await run();
    expect(log).toContain('Project context: 2 read, 317 tokens, 1 left out');
  });

  it('makes the same number of LLM calls with and without documents', async () => {
    const withDocs = await setup({ agentPaths: ['a.md'] }).run();
    const without = await setup({}).run();
    expect(withDocs.llmCalls).toBe(without.llmCalls);
  });

  it('with no documents: no section, empty specs_read and the reader is not called', async () => {
    const { run, readCalls } = setup({});
    const { trace, user } = await run();
    expect(user).not.toContain('## Project context');
    expect(trace.specs_read).toEqual([]);
    expect(readCalls).toEqual([]);
  });
});
