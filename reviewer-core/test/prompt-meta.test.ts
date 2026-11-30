import { describe, it, expect } from 'vitest';
import { MockLLMProvider, MockGitClient } from '../../server/src/adapters/mocks.js';
import { assemblePrompt, reviewPullRequest, type PromptBuiltEvent } from '../src/index.js';

const FULL = {
  system: 'AGENT-SYS',
  task: 'Review PR #1',
  prDescription: 'b'.repeat(4100),
  intent: {
    intent: 'Add login', in_scope: ['auth'], out_of_scope: [],
    risk_areas: [{ label: 'session', kind: 'security' }], evidence_level: 'high' as const,
  },
  skills: ['skill'], memory: ['m'], repoMap: 'map', specs: ['s1', 's2'], callers: 'c',
  diff: '@@ -1 +1 @@\n-a\n+b',
};

describe('assemblePrompt meta', () => {
  it('section sizes add up exactly to the final messages', () => {
    const { messages, meta } = assemblePrompt(FULL);
    const rendered = meta.sections.filter((s) => s.status !== 'skipped');
    const sum = rendered.reduce((n, s) => n + s.chars, 0);
    expect(meta.systemChars).toBe(messages[0]!.content.length);
    expect(meta.userChars).toBe(messages[1]!.content.length);
    expect(meta.promptChars).toBe(meta.systemChars + meta.userChars);
    expect(sum + meta.separatorChars).toBe(meta.promptChars);
  });

  it('orders sections as rendered; diff is last; orders are 1..n', () => {
    const { meta } = assemblePrompt(FULL);
    const names = meta.sections.filter((s) => s.order !== null).map((s) => s.name);
    expect(names).toEqual([
      'system', 'injection_guard', 'task', 'pr_description', 'derived_intent',
      'skills', 'memory', 'repo_map', 'project_context', 'callers', 'diff',
    ]);
    expect(meta.sections.filter((s) => s.order !== null).map((s) => s.order)).toEqual(
      Array.from({ length: 11 }, (_, i) => i + 1),
    );
  });

  it('marks truncated PR description with a closed reason', () => {
    const s = assemblePrompt(FULL).meta.sections.find((x) => x.name === 'pr_description')!;
    expect(s.status).toBe('truncated');
    expect(s.reason).toBe('max_chars');
  });

  it('marks absent optional sections skipped/empty with chars 0', () => {
    const { meta } = assemblePrompt({ system: 'S', diff: 'D' });
    const skipped = meta.sections.filter((s) => s.status === 'skipped');
    expect(skipped.map((s) => s.name).sort()).toEqual(
      ['callers', 'derived_intent', 'memory', 'pr_description', 'project_context', 'repo_map', 'skills', 'task'],
    );
    expect(skipped.every((s) => s.reason === 'empty' && s.chars === 0 && s.order === null)).toBe(true);
  });

  it('meta contains no content: only numbers and closed-union strings', () => {
    const canary = 'CANARY-SECRET-sk_live_123';
    const { meta } = assemblePrompt({ ...FULL, diff: canary, skills: [canary], specs: [canary] });
    expect(JSON.stringify(meta)).not.toContain(canary);
    expect(JSON.stringify(meta)).not.toContain('AGENT-SYS');
  });
});

describe('reviewPullRequest onPromptBuilt', () => {
  const fixture = { verdict: 'approve', summary: 's', score: 90, findings: [] };

  it('fires once per LLM request with the request model, phase and chunkIndex', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();
    const events: PromptBuiltEvent[] = [];
    await reviewPullRequest({
      systemPrompt: 'sys', model: 'gpt-4.1', diff, llm, onPromptBuilt: (e) => events.push(e),
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ phase: 'review', chunkIndex: 0, model: 'gpt-4.1' });
    expect(events[0]!.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('a throwing hook does not break the review', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();
    const out = await reviewPullRequest({
      systemPrompt: 'sys', model: 'm', diff, llm,
      onPromptBuilt: () => { throw new Error('CANARY boom'); },
    });
    expect(out.review.verdict).toBe('approve');
  });

  it('an async hook that rejects does not surface as an unhandled rejection', async () => {
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const diff = await new MockGitClient().diff();
    const unhandled: unknown[] = [];
    const h = (r: unknown) => unhandled.push(r);
    let called = false;
    process.on('unhandledRejection', h);
    const out = await reviewPullRequest({
      systemPrompt: 'sys', model: 'm', diff, llm,
      onPromptBuilt: (async () => { called = true; throw new Error('CANARY async boom'); }) as never,
    });
    await new Promise((r) => setTimeout(r, 10));
    process.off('unhandledRejection', h);
    expect(called).toBe(true);
    expect(out.review.verdict).toBe('approve');
    expect(unhandled).toEqual([]);
  });

  it('the hook does not change the prompt sent to the LLM', async () => {
    const diff = await new MockGitClient().diff();
    const run = async (hook: boolean) => {
      const llm = new MockLLMProvider('openai', { structured: fixture });
      const seen: unknown[] = [];
      const orig = llm.completeStructured.bind(llm);
      llm.completeStructured = ((req: { messages: unknown }) => { seen.push(req.messages); return orig(req as never); }) as never;
      await reviewPullRequest({
        systemPrompt: 'sys', model: 'm', diff, llm, task: 't',
        ...(hook ? { onPromptBuilt: () => undefined } : {}),
      });
      return seen;
    };
    expect(await run(true)).toEqual(await run(false));
  });
});

describe('empty derived intent', () => {
  const sec = (intent: Parameters<typeof assemblePrompt>[0]['intent']) =>
    assemblePrompt({ ...FULL, intent }).meta.sections.find((s) => s.name === 'derived_intent');
  const empty = { intent: '', in_scope: [], out_of_scope: [], risk_areas: [], evidence_level: 'low' as const };

  it.each([
    ['fully empty', empty],
    ['whitespace-only text', { ...empty, intent: '  \n ' }],
    ['blank list items', { ...empty, in_scope: [''], out_of_scope: ['  '], risk_areas: [{ label: ' ', kind: 'other' }] }],
  ])('%s -> section skipped, no "Derived intent" in prompt', (_n, intent) => {
    expect(sec(intent)?.status).toBe('skipped');
    const { messages } = assemblePrompt({ ...FULL, intent });
    expect(messages.map((m) => m.content).join('\n')).not.toContain('## Derived intent');
  });

  it('mixed valid + blank items keeps only the valid ones', () => {
    const { messages } = assemblePrompt({
      ...FULL,
      intent: { ...empty, in_scope: ['', 'auth', '  '], out_of_scope: [''] },
    });
    const text = messages.map((m) => m.content).join('\n');
    expect(text).toContain('## Derived intent');
    expect(text).toContain('In scope:\n- auth');
    expect(text).not.toContain('Out of scope:');
    expect(text).not.toMatch(/- \s*\n/);
  });
});
