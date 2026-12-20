import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import type { LlmCall } from '@devdigest/shared';

// Stub the OpenAI SDK: the provider calls `client.chat.completions.create`.
const create = vi.fn();
vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create } };
  },
}));

import { OpenRouterProvider } from '../src/llm/openrouter.js';

const Schema = z.object({ ok: z.boolean() });

function response(over: {
  id?: string;
  content?: string;
  finish?: string;
  reasoning?: string | null;
  details?: unknown[];
  reasoningTokens?: number;
}) {
  return {
    id: over.id ?? 'gen-1',
    choices: [
      {
        finish_reason: over.finish ?? 'stop',
        message: {
          content: over.content ?? '{"ok":true}',
          ...(over.reasoning !== undefined ? { reasoning: over.reasoning } : {}),
          ...(over.details ? { reasoning_details: over.details } : {}),
        },
      },
    ],
    usage: {
      prompt_tokens: 100,
      completion_tokens: 40,
      ...(over.reasoningTokens != null
        ? { completion_tokens_details: { reasoning_tokens: over.reasoningTokens } }
        : {}),
    },
  };
}

async function run(id: 'openrouter' | 'openai' = 'openrouter') {
  const attempts: Omit<LlmCall, 'chunk'>[] = [];
  const res = await new OpenRouterProvider('k', { id }).completeStructured({
    model: 'deepseek/deepseek-v4',
    schema: Schema,
    schemaName: 'Out',
    messages: [{ role: 'user', content: 'hi' }],
    maxRetries: 2,
    onAttempt: (a) => attempts.push(a),
  });
  return { res, attempts };
}

describe('OpenRouterProvider reasoning capture', () => {
  beforeEach(() => create.mockReset());

  it('requests reasoning next to the json_schema response_format', async () => {
    create.mockResolvedValueOnce(response({}));
    await run();
    const body = create.mock.calls[0]![0];
    expect(body.reasoning).toEqual({ enabled: true });
    expect(body.response_format.type).toBe('json_schema');
  });

  it('does not send the OpenRouter-only reasoning param when driving OpenAI', async () => {
    create.mockResolvedValueOnce(response({}));
    await run('openai');
    expect(create.mock.calls[0]![0].reasoning).toBeUndefined();
  });

  it('reports one attempt with id, finish_reason, tokens and the reasoning text', async () => {
    create.mockResolvedValueOnce(response({ id: 'gen-abc', reasoning: 'Let me look at the diff', reasoningTokens: 12 }));
    const { res, attempts } = await run();
    expect(res.data).toEqual({ ok: true });
    expect(attempts).toEqual([
      {
        attempt: 1,
        generation_id: 'gen-abc',
        finish_reason: 'stop',
        tokens_in: 100,
        tokens_out: 40,
        reasoning_tokens: 12,
        reasoning: 'Let me look at the diff',
        reasoning_hidden: false,
        parsed: true,
      },
    ]);
  });

  it('records a failed parse attempt before the repair retry, each with its reasoning', async () => {
    create
      .mockResolvedValueOnce(response({ id: 'gen-1', content: 'not json', reasoning: 'first try' }))
      .mockResolvedValueOnce(response({ id: 'gen-2', reasoning: 'second try' }));
    const { res, attempts } = await run();
    expect(res.attempts).toBe(2);
    expect(attempts.map((a) => [a.attempt, a.generation_id, a.parsed, a.reasoning])).toEqual([
      [1, 'gen-1', false, 'first try'],
      [2, 'gen-2', true, 'second try'],
    ]);
  });

  it('reports every attempt even when all of them fail the schema', async () => {
    create.mockResolvedValue(response({ content: 'nope', reasoning: 'r' }));
    const attempts: Omit<LlmCall, 'chunk'>[] = [];
    await expect(
      new OpenRouterProvider('k').completeStructured({
        model: 'm',
        schema: Schema,
        schemaName: 'Out',
        messages: [{ role: 'user', content: 'hi' }],
        maxRetries: 1,
        onAttempt: (a) => attempts.push(a),
      }),
    ).rejects.toThrow(/failed schema validation/);
    expect(attempts.map((a) => a.parsed)).toEqual([false, false]);
  });

  it('takes the text from reasoning_details when message.reasoning is absent', async () => {
    create.mockResolvedValueOnce(
      response({
        details: [
          { type: 'reasoning.summary', summary: 'Summary part' },
          { type: 'reasoning.text', text: 'Text part' },
        ],
      }),
    );
    const { attempts } = await run();
    expect(attempts[0]!.reasoning).toBe('Summary part\nText part');
    expect(attempts[0]!.reasoning_hidden).toBe(false);
  });

  it('marks encrypted-only reasoning as hidden, with no text', async () => {
    create.mockResolvedValueOnce(response({ details: [{ type: 'reasoning.encrypted', data: 'xyz' }] }));
    const { attempts } = await run();
    expect(attempts[0]!.reasoning).toBeNull();
    expect(attempts[0]!.reasoning_hidden).toBe(true);
  });

  it('returns null reasoning and still succeeds when the model gives none', async () => {
    create.mockResolvedValueOnce(response({}));
    const { res, attempts } = await run();
    expect(res.data).toEqual({ ok: true });
    expect(attempts[0]!.reasoning).toBeNull();
    expect(attempts[0]!.reasoning_tokens).toBeNull();
    expect(attempts[0]!.reasoning_hidden).toBe(false);
  });
});
