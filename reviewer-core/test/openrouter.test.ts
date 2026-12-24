import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { z } from 'zod';
import { OpenRouterProvider } from '../src/llm/openrouter.js';

let server: Server | undefined;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
});

const answer = (content: string, finish_reason = 'stop') => (res: ServerResponse) =>
  void res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason }] }));

/** What OpenRouter does while a model loops: headers, then keep-alive blanks, no answer. */
const hang = (res: ServerResponse) => void res.write(' ');

async function run(
  replies: ((res: ServerResponse) => void)[],
  opts: { id?: 'openai'; maxTokens?: number; maxRetries?: number } = {},
) {
  const bodies: Record<string, unknown>[] = [];
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      bodies.push(JSON.parse(raw));
      res.writeHead(200, { 'content-type': 'application/json' });
      replies[bodies.length - 1]?.(res);
    });
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const provider = new OpenRouterProvider('key', {
    baseURL: `http://127.0.0.1:${port}`,
    answerTimeoutMs: 300,
    ...(opts.id ? { id: opts.id } : {}),
  });
  const result = provider.completeStructured({
    model: 'm',
    messages: [{ role: 'user', content: 'x' }],
    schema: z.object({ ok: z.boolean() }),
    schemaName: 'T',
    ...(opts.maxTokens ? { maxTokens: opts.maxTokens } : {}),
    ...(opts.maxRetries !== undefined ? { maxRetries: opts.maxRetries } : {}),
  });
  return { bodies, result };
}

const good = answer('{"ok":true}');

it('excludes the provider that drops reasoning and caps the output', async () => {
  const { bodies, result } = await run([good]);
  await result;
  expect(bodies[0]).toMatchObject({ provider: { ignore: ['inworld'] }, max_tokens: 100_000 });
});

it("keeps the caller's own cap", async () => {
  const { bodies, result } = await run([good], { maxTokens: 500 });
  await result;
  expect(bodies[0]).toMatchObject({ max_tokens: 500 });
});

it('sends neither to another OpenAI-compatible endpoint', async () => {
  const { bodies, result } = await run([good], { id: 'openai' });
  await result;
  expect(bodies[0]).not.toHaveProperty('provider');
  expect(bodies[0]).not.toHaveProperty('max_tokens');
});

it('drops an answer that never ends and tries again', async () => {
  const { bodies, result } = await run([hang, good]);
  await expect(result).resolves.toMatchObject({ data: { ok: true }, attempts: 2 });
  expect(bodies[1]?.messages).toEqual(bodies[0]?.messages);
});

it('fails with a clear message when every answer hangs', async () => {
  const { result } = await run([hang, hang], { maxRetries: 1 });
  await expect(result).rejects.toThrow('No complete answer within 0.3s');
});

it('asks for a shorter answer without sending the truncated one back', async () => {
  const { bodies, result } = await run([answer('{"ok": "aaaa', 'length'), good]);
  await expect(result).resolves.toMatchObject({ attempts: 2 });
  expect(JSON.stringify(bodies[1])).not.toContain('aaaa');
  expect(JSON.stringify(bodies[1])).toContain('much shorter');
});
