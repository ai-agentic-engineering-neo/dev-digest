import { expect, it, vi } from 'vitest';
import { z } from 'zod';
import { OpenRouterProvider } from '../src/llm/openrouter.js';

const sentBody = async (id: 'openrouter' | 'openai') => {
  const create = vi.fn(async (_body: unknown) => ({
    choices: [{ message: { content: '{"ok":true}' } }],
  }));
  const provider = new OpenRouterProvider('key', { id });
  Object.assign(provider, { client: { chat: { completions: { create } } } });
  await provider.completeStructured({
    model: 'm',
    messages: [{ role: 'user', content: 'x' }],
    schema: z.object({ ok: z.boolean() }),
    schemaName: 'T',
  });
  return create.mock.calls[0]?.[0];
};

it('excludes the provider that drops reasoning, on OpenRouter only', async () => {
  expect(await sentBody('openrouter')).toHaveProperty('provider', { ignore: ['inworld'] });
  expect(await sentBody('openai')).not.toHaveProperty('provider');
});
