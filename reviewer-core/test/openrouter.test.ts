/** OpenRouterProvider request body + model listing (M3, S5). No network: the SDK client is stubbed. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { z } from 'zod';
import { OpenRouterProvider } from '../src/index.js';

const Schema = z.object({ ok: z.boolean() });

function stubbed(id: 'openai' | 'openrouter' = 'openrouter') {
  const provider = new OpenRouterProvider('test-key', { id });
  const create = vi.fn(async () => ({
    choices: [{ message: { content: '{"ok":true}' } }],
    usage: { prompt_tokens: 3, completion_tokens: 2, cost: 0.0001 },
  }));
  // Test-only: replace the private OpenAI client so no request leaves the process.
  (provider as unknown as { client: unknown }).client = { chat: { completions: { create } } };
  return { provider, create };
}

const req = { model: 'm', schema: Schema, schemaName: 'X', messages: [{ role: 'user' as const, content: 'hi' }] };

describe('OpenRouterProvider.completeStructured body', () => {
  it('sends provider.require_parameters only when the request opts in', async () => {
    const { provider, create } = stubbed();
    await provider.completeStructured({ ...req, requireParameters: true });
    expect(create.mock.calls[0]![0]).toMatchObject({ provider: { require_parameters: true } });
  });

  it('does not send it by default (not global)', async () => {
    const { provider, create } = stubbed();
    await provider.completeStructured(req);
    expect(create.mock.calls[0]![0]).not.toHaveProperty('provider');
  });

  it('never sends it to a non-OpenRouter endpoint', async () => {
    const { provider, create } = stubbed('openai');
    await provider.completeStructured({ ...req, requireParameters: true });
    expect(create.mock.calls[0]![0]).not.toHaveProperty('provider');
  });
});

describe('OpenRouterProvider.listModels structured_output', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('maps supported_parameters → structured_output (true / false / unknown)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          data: [
            { id: 'a', pricing: { prompt: '0.0000001', completion: '0.0000004' }, supported_parameters: ['tools', 'structured_outputs'] },
            { id: 'b', pricing: { prompt: '0.0000001', completion: '0.0000005' }, supported_parameters: ['tools'] },
            { id: 'c', pricing: { prompt: '0.0000001', completion: '0.0000006' } },
          ],
        }),
      })),
    );
    const models = await new OpenRouterProvider('k').listModels();
    expect(models.map((m) => [m.id, m.structured_output])).toEqual([
      ['a', true],
      ['b', false],
      ['c', null],
    ]);
  });
});
