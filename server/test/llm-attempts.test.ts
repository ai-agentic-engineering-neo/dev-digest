import { describe, it, expect, vi } from 'vitest';
import { z } from 'zod';
import type { LlmCall } from '@devdigest/shared';

// Stub both SDKs: only the structured-output call path is exercised.
const openaiCreate = vi.fn();
const anthropicCreate = vi.fn();
vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: openaiCreate } };
  },
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: anthropicCreate };
  },
}));

import { OpenAIProvider } from '../src/adapters/llm/openai.js';
import { AnthropicProvider } from '../src/adapters/llm/anthropic.js';

const Schema = z.object({ ok: z.boolean() });
const request = (attempts: Omit<LlmCall, 'chunk'>[]) => ({
  model: 'gpt-4.1',
  schema: Schema,
  schemaName: 'Out',
  messages: [{ role: 'user' as const, content: 'hi' }],
  onAttempt: (a: Omit<LlmCall, 'chunk'>) => attempts.push(a),
});

describe('studio providers report attempt metadata without reasoning', () => {
  it('OpenAI: generation id, finish_reason, tokens; reasoning null', async () => {
    openaiCreate.mockResolvedValueOnce({
      id: 'chatcmpl-1',
      choices: [{ finish_reason: 'stop', message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 30, completion_tokens: 7, completion_tokens_details: { reasoning_tokens: 4 } },
    });
    const attempts: Omit<LlmCall, 'chunk'>[] = [];
    await new OpenAIProvider('k').completeStructured(request(attempts));
    expect(attempts).toEqual([
      {
        attempt: 1,
        generation_id: 'chatcmpl-1',
        finish_reason: 'stop',
        tokens_in: 30,
        tokens_out: 7,
        reasoning_tokens: 4,
        reasoning: null,
        reasoning_hidden: false,
        parsed: true,
      },
    ]);
  });

  it('Anthropic: message id, stop_reason, tokens; reasoning null', async () => {
    anthropicCreate.mockResolvedValueOnce({
      id: 'msg_1',
      stop_reason: 'tool_use',
      content: [{ type: 'tool_use', name: 'Out', input: { ok: true } }],
      usage: { input_tokens: 40, output_tokens: 9 },
    });
    const attempts: Omit<LlmCall, 'chunk'>[] = [];
    await new AnthropicProvider('k').completeStructured({ ...request(attempts), model: 'claude-sonnet-5-5' });
    expect(attempts).toEqual([
      {
        attempt: 1,
        generation_id: 'msg_1',
        finish_reason: 'tool_use',
        tokens_in: 40,
        tokens_out: 9,
        reasoning_tokens: null,
        reasoning: null,
        reasoning_hidden: false,
        parsed: true,
      },
    ]);
  });
});
