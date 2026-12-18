import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';

/**
 * AC-14: `StructuredRequest.transportRetries` is applied at both retry layers
 * (adapter `withRetry` and the SDK per-request `maxRetries`). Both SDKs are
 * mocked: no network, no keys.
 */
const sdk = vi.hoisted(() => ({
  openaiCreate: vi.fn(),
  anthropicCreate: vi.fn(),
}));

vi.mock('openai', () => ({
  default: class {
    chat = { completions: { create: sdk.openaiCreate } };
    models = { list: vi.fn() };
    embeddings = { create: vi.fn() };
  },
}));
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create: sdk.anthropicCreate };
    models = { list: vi.fn() };
  },
}));

import { OpenAIProvider } from '../src/adapters/llm/openai.js';
import { AnthropicProvider } from '../src/adapters/llm/anthropic.js';

const schema = z.object({ a: z.string() });
const base = {
  model: 'gpt-4.1',
  schema,
  schemaName: 'probe',
  messages: [{ role: 'user' as const, content: 'hi' }],
  maxRetries: 0,
};

const openaiOk = { choices: [{ message: { content: '{"a":"x"}' } }], usage: { prompt_tokens: 3, completion_tokens: 2 } };
const anthropicOk = {
  content: [{ type: 'tool_use', input: { a: 'x' } }],
  usage: { input_tokens: 3, output_tokens: 2 },
};
const http503 = () => Object.assign(new Error('503 Service Unavailable'), { status: 503 });

beforeEach(() => {
  sdk.openaiCreate.mockReset();
  sdk.anthropicCreate.mockReset();
});

describe('AC-14 transportRetries (OpenAI adapter)', () => {
  it('AC-14 transportRetries 0 passes { maxRetries: 0 } as the second argument of chat.completions.create', async () => {
    sdk.openaiCreate.mockResolvedValue(openaiOk);
    const res = await new OpenAIProvider('k').completeStructured({ ...base, transportRetries: 0 });
    expect(res.data).toEqual({ a: 'x' });
    expect(sdk.openaiCreate).toHaveBeenCalledTimes(1);
    expect(sdk.openaiCreate.mock.calls[0]![1]).toEqual({ maxRetries: 0 });
  });

  it('AC-14 transportRetries 0 makes exactly one request on a 5xx (no adapter retry)', async () => {
    sdk.openaiCreate.mockRejectedValue(http503());
    await expect(new OpenAIProvider('k').completeStructured({ ...base, transportRetries: 0 })).rejects.toBeTruthy();
    expect(sdk.openaiCreate).toHaveBeenCalledTimes(1);
  });

  it('AC-14 transportRetries 2 forwards { maxRetries: 2 } and allows two adapter retries', async () => {
    sdk.openaiCreate.mockRejectedValue(http503());
    await expect(new OpenAIProvider('k').completeStructured({ ...base, transportRetries: 2 })).rejects.toBeTruthy();
    expect(sdk.openaiCreate).toHaveBeenCalledTimes(3);
    expect(sdk.openaiCreate.mock.calls[0]![1]).toEqual({ maxRetries: 2 });
  });

  it('AC-14 transportRetries undefined sends no second argument (behaviour unchanged)', async () => {
    sdk.openaiCreate.mockResolvedValue(openaiOk);
    await new OpenAIProvider('k').completeStructured(base);
    expect(sdk.openaiCreate).toHaveBeenCalledTimes(1);
    expect(sdk.openaiCreate.mock.calls[0]).toHaveLength(1);
  });
});

describe('AC-14 transportRetries (Anthropic adapter)', () => {
  const req = { ...base, model: 'claude-sonnet-4-6' };

  it('AC-14 transportRetries 0 passes { maxRetries: 0 } as the second argument of messages.create', async () => {
    sdk.anthropicCreate.mockResolvedValue(anthropicOk);
    const res = await new AnthropicProvider('k').completeStructured({ ...req, transportRetries: 0 });
    expect(res.data).toEqual({ a: 'x' });
    expect(sdk.anthropicCreate).toHaveBeenCalledTimes(1);
    expect(sdk.anthropicCreate.mock.calls[0]![1]).toEqual({ maxRetries: 0 });
  });

  it('AC-14 transportRetries 0 makes exactly one request on a 5xx (no adapter retry)', async () => {
    sdk.anthropicCreate.mockRejectedValue(http503());
    await expect(new AnthropicProvider('k').completeStructured({ ...req, transportRetries: 0 })).rejects.toBeTruthy();
    expect(sdk.anthropicCreate).toHaveBeenCalledTimes(1);
  });

  it('AC-14 transportRetries undefined sends no second argument (behaviour unchanged)', async () => {
    sdk.anthropicCreate.mockResolvedValue(anthropicOk);
    await new AnthropicProvider('k').completeStructured(req);
    expect(sdk.anthropicCreate).toHaveBeenCalledTimes(1);
    expect(sdk.anthropicCreate.mock.calls[0]).toHaveLength(1);
  });
});
