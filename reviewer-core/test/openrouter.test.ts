import { describe, it, expect, vi, afterEach } from 'vitest';
import { z } from 'zod';
import { OpenRouterProvider } from '../src/index.js';

/** The OpenAI SDK is replaced: no keys, no network. */
const { answers } = vi.hoisted(() => ({ answers: [] as { content: string; finish: string }[] }));

vi.mock('openai', () => ({
  default: class {
    chat = {
      completions: {
        create: async () => {
          const next = answers.shift()!;
          return {
            choices: [{ message: { content: next.content }, finish_reason: next.finish }],
            usage: { prompt_tokens: 100, completion_tokens: 40, cost: 0.002 },
          };
        },
      },
    };
  },
}));

const request = {
  model: 'm',
  schema: z.object({ items: z.array(z.string()) }),
  schemaName: 'Answer',
  messages: [{ role: 'user' as const, content: 'go' }],
};

const failure = async (maxRetries: number) =>
  new OpenRouterProvider('test-key')
    .completeStructured({ ...request, maxRetries })
    .then(
      () => {
        throw new Error('expected a failure');
      },
      (err: Error & { diagnostics?: Record<string, unknown> }) => err,
    );

describe('OpenRouterProvider.completeStructured failure', () => {
  afterEach(() => {
    answers.length = 0;
  });

  it('keeps the message and attaches why it failed, without the answer', async () => {
    const content = 'SECRET-ANSWER {"items": ["a",';
    answers.push({ content, finish: 'length' });
    const err = await failure(0);

    expect(err.message).toBe('OpenRouter structured output failed schema validation for Answer');
    expect(err.diagnostics).toEqual({
      finishReason: 'length',
      parseError: expect.stringContaining('not valid JSON'),
      rawLength: content.length,
      tokensIn: 100,
      tokensOut: 40,
      costUsd: 0.002,
    });
    expect(JSON.stringify(err.diagnostics)).not.toContain('SECRET');
  });

  it('describes the last attempt, sums usage and truncates a long schema error', async () => {
    const content = JSON.stringify({ items: Array.from({ length: 100 }, (_, i) => i) });
    answers.push({ content: 'nope', finish: 'length' }, { content, finish: 'stop' });
    const { diagnostics } = await failure(1);

    expect(diagnostics).toMatchObject({
      finishReason: 'stop',
      rawLength: content.length,
      tokensIn: 200,
      tokensOut: 80,
      costUsd: 0.004,
    });
    expect(diagnostics?.parseError).toMatch(/^- items\.0: /);
    expect(diagnostics?.parseError).toHaveLength(500);
  });
});
