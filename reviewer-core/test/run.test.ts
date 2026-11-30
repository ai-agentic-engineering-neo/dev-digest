import { describe, it, expect } from 'vitest';
import type { LLMProvider, StructuredResult } from '@devdigest/shared';
import { MockLLMProvider, MockGitClient } from '../../server/src/adapters/mocks.js';
import { reviewPullRequest } from '../src/index.js';

/**
 * Engine-level test for reviewPullRequest (the core lifted out of the server's
 * runOneAgent). Uses the server's mock LLM + git so we exercise the real
 * assemble → completeStructured → reduce → grounding pipeline with no DB/SSE.
 */
describe('reviewPullRequest (engine)', () => {
  // One grounded finding (line 11 is in the MockGitClient diff) + one
  // hallucinated finding (line 999) the grounding gate must drop.
  const fixture = {
    verdict: 'request_changes',
    summary: 'secret key committed',
    score: 38,
    findings: [
      {
        id: 'f1',
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded Stripe secret key',
        file: 'src/config.ts',
        start_line: 11,
        end_line: 11,
        rationale: 'sk_live in diff',
        confidence: 0.98,
        kind: 'finding',
      },
      {
        id: 'f-hallucinated',
        severity: 'WARNING',
        category: 'bug',
        title: 'phantom finding on a line not in the diff',
        file: 'src/config.ts',
        start_line: 999,
        end_line: 999,
        rationale: 'not real',
        confidence: 0.3,
        kind: 'finding',
      },
    ],
  };

  it('single-pass: assembles, grounds, drops the hallucinated finding', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();

    const events: string[] = [];
    const outcome = await reviewPullRequest({
      systemPrompt: 'security reviewer',
      model: 'gpt-4.1',
      diff,
      llm,
      task: 'Review PR #482',
      onEvent: (e) => events.push(e.msg),
    });

    expect(outcome.mode).toBe('single-pass');
    expect(outcome.grounding).toBe('1/2 passed');
    expect(outcome.review.findings).toHaveLength(1);
    expect(outcome.review.findings[0]!.start_line).toBe(11);
    expect(outcome.dropped).toHaveLength(1);
    // Score is derived from the SURVIVING findings, not the model's self-reported
    // 38: one CRITICAL remains after grounding ⇒ 100 − 35 = 65.
    expect(outcome.review.score).toBe(65);
    // progress is surfaced (server bridges this onto SSE; runner logs it)
    expect(events.some((m) => m.includes('Citation grounding'))).toBe(true);
  });

  it('passes linked skills to the model inside the system message', async () => {
    const clean = { verdict: 'approve', summary: 'ok', score: 100, findings: [] };
    const llm = new MockLLMProvider('openai', { structured: clean });
    const diff = await new MockGitClient().diff();

    const outcome = await reviewPullRequest({
      systemPrompt: 'test quality reviewer',
      model: 'gpt-4.1',
      diff,
      llm,
      skills: ['### test-branch-coverage\n\nFlag untested branches.'],
    });

    const call = llm.calls.find((c) => c.method === 'completeStructured');
    const messages = (call!.req as { messages: { role: string; content: string }[] }).messages;
    expect(messages[0]!.role).toBe('system');
    expect(messages[0]!.content).toContain('### test-branch-coverage');
    expect(messages[1]!.content).not.toContain('test-branch-coverage');
    expect(outcome.assembly.skills).toContain('Flag untested branches.');
  });

  describe('intent + scope filter (M3)', () => {
    const at11 = {
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'r',
      confidence: 0.8,
      kind: 'finding',
    };
    const scoped = {
      verdict: 'comment',
      summary: 's',
      score: 50,
      findings: [
        { ...at11, id: 'in', severity: 'WARNING', category: 'bug', title: 'in-scope bug', scope: 'in' },
        { ...at11, id: 'nit', severity: 'SUGGESTION', category: 'style', title: 'out nit', scope: 'out' },
        { ...at11, id: 'sec', severity: 'SUGGESTION', category: 'security', title: 'out security', scope: 'out' },
        { ...at11, id: 'perf', severity: 'WARNING', category: 'perf', title: 'out perf warning', scope: 'out' },
      ],
    };
    const intent = { summary: 'Add Stripe config', in_scope: ['config'], out_of_scope: [], confidence: 'high' as const };

    it('passes the intent to the model and filters out-of-scope noise (D-A kept, one event per drop)', async () => {
      const llm = new MockLLMProvider('openai', { structured: scoped });
      const diff = await new MockGitClient().diff();
      const events: string[] = [];
      const outcome = await reviewPullRequest({
        systemPrompt: 's',
        model: 'm',
        diff,
        llm,
        intent,
        applyScopeFilter: true,
        onEvent: (e) => events.push(e.msg),
      });

      const messages = (llm.calls[0]!.req as { messages: { content: string }[] }).messages;
      expect(messages[1]!.content).toContain('## Derived intent');
      expect(outcome.assembly.intent).toContain('Add Stripe config');

      expect(outcome.review.findings.map((x) => x.id)).toEqual(['in', 'sec']);
      expect(outcome.scope.applied).toBe(true);
      expect(outcome.scope.dropped.map((d) => d.finding.id)).toEqual(['nit', 'perf']);
      expect(events.filter((m) => m.startsWith('scope filter dropped'))).toHaveLength(2);
      // score from the kept findings only: 100 − 12 (WARNING) − 3 (SUGGESTION)
      expect(outcome.review.score).toBe(85);
    });

    it('applyScopeFilter=false (stale / low confidence) keeps everything, tags intact', async () => {
      const llm = new MockLLMProvider('openai', { structured: scoped });
      const diff = await new MockGitClient().diff();
      const outcome = await reviewPullRequest({ systemPrompt: 's', model: 'm', diff, llm, intent });
      expect(outcome.scope).toEqual({ applied: false, dropped: [], collapsed: [] });
      expect(outcome.review.findings).toHaveLength(4);
      expect(outcome.review.findings.find((x) => x.id === 'nit')!.scope).toBe('out');
    });

    it('without intent: no filter even if asked, and stray scope tags are stripped', async () => {
      const llm = new MockLLMProvider('openai', { structured: scoped });
      const diff = await new MockGitClient().diff();
      const outcome = await reviewPullRequest({ systemPrompt: 's', model: 'm', diff, llm, applyScopeFilter: true });
      const messages = (llm.calls[0]!.req as { messages: { content: string }[] }).messages;
      expect(messages[1]!.content).not.toContain('## Derived intent');
      expect(outcome.scope.applied).toBe(false);
      expect(outcome.review.findings).toHaveLength(4);
      expect(outcome.review.findings.every((x) => !('scope' in x))).toBe(true);
    });
  });

  it('score is deterministic from findings: a clean approve scores 100', async () => {
    // Model "approves" but reports a nonsense low score (the cheap-model bug).
    // The engine must ignore that and score the zero findings as a perfect 100.
    const clean = { verdict: 'approve', summary: 'looks good', score: 10, findings: [] };
    const llm = new MockLLMProvider('openai', { structured: clean });
    const diff = await new MockGitClient().diff();

    const outcome = await reviewPullRequest({
      systemPrompt: 'security reviewer',
      model: 'deepseek/deepseek-v4-flash',
      diff,
      llm,
      task: 'Review PR #5',
    });

    expect(outcome.review.findings).toHaveLength(0);
    expect(outcome.review.score).toBe(100);
  });

  it('checkCancelled throwing aborts before the LLM call', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();
    await expect(
      reviewPullRequest({
        systemPrompt: 's',
        model: 'gpt-4.1',
        diff,
        llm,
        checkCancelled: () => {
          throw new Error('cancelled');
        },
      }),
    ).rejects.toThrow('cancelled');
  });

  it('forwards sessionId to every LLM call (OpenRouter session grouping)', async () => {
    const seen: (string | undefined)[] = [];
    const recorder: LLMProvider = {
      id: 'openrouter',
      async completeStructured<T>(req): Promise<StructuredResult<T>> {
        seen.push(req.sessionId);
        return {
          data: fixture as unknown as T,
          model: req.model,
          tokensIn: 0,
          tokensOut: 0,
          costUsd: 0,
          raw: '',
          attempts: 1,
        };
      },
      async listModels() {
        return [];
      },
      async complete() {
        throw new Error('not used');
      },
      async embed() {
        return [];
      },
    };
    const diff = await new MockGitClient().diff();
    await reviewPullRequest({ systemPrompt: 's', model: 'm', diff, llm: recorder, sessionId: 'sess-abc' });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((s) => s === 'sess-abc')).toBe(true);
  });

  describe('costUsd aggregation across chunks', () => {
    /** LLM stub that reports a fixed per-call cost sequence (one entry per chunk). */
    function llmWithCosts(costs: (number | null)[]): LLMProvider {
      let call = 0;
      return {
        id: 'openrouter',
        async completeStructured<T>(req): Promise<StructuredResult<T>> {
          return {
            data: fixture as unknown as T,
            model: req.model,
            tokensIn: 10,
            tokensOut: 5,
            costUsd: costs[call++] ?? null,
            raw: '',
            attempts: 1,
          };
        },
        async listModels() {
          return [];
        },
        async complete() {
          throw new Error('not used');
        },
        async embed() {
          return [];
        },
      };
    }

    /** Two-file diff → map-reduce makes one LLM call per file. */
    async function twoFileDiff() {
      const diff = await new MockGitClient().diff();
      return { ...diff, files: [diff.files[0]!, { ...diff.files[0]!, path: 'src/other.ts' }] };
    }

    it('sums costUsd over all map-reduce chunks', async () => {
      const outcome = await reviewPullRequest({
        systemPrompt: 's',
        model: 'm',
        diff: await twoFileDiff(),
        llm: llmWithCosts([0.001, 0.002]),
        strategy: 'map-reduce',
      });
      expect(outcome.mode).toBe('map-reduce');
      expect(outcome.tokensIn).toBe(20);
      expect(outcome.costUsd).toBeCloseTo(0.003, 10);
    });

    it('is null when any chunk has an unknown cost (never a misleading partial sum)', async () => {
      const outcome = await reviewPullRequest({
        systemPrompt: 's',
        model: 'm',
        diff: await twoFileDiff(),
        llm: llmWithCosts([0.001, null]),
        strategy: 'map-reduce',
      });
      expect(outcome.mode).toBe('map-reduce');
      expect(outcome.costUsd).toBeNull();
    });
  });
});
