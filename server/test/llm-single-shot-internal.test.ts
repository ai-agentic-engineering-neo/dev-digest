import { describe, it, expect, vi } from 'vitest';

const ctor = vi.hoisted(() => vi.fn());
vi.mock('@devdigest/reviewer-core', async (orig) => {
  const actual = await orig<typeof import('@devdigest/reviewer-core')>();
  return {
    ...actual,
    OpenRouterProvider: class {
      constructor(key: string, opts: unknown) {
        ctor(key, opts);
      }
    },
  };
});

import { Container } from '../src/platform/container.js';

const secrets = { get: async () => 'fake-key', set: async () => {}, delete: async () => {}, has: async () => true };
const mk = (overrides = {}) =>
  new Container({} as never, {} as never, { secrets: secrets as never, ...overrides });

describe('AC-14 Container.llmSingleShot', () => {
  it('AC-14 openrouter builds a fresh provider with maxRetries: 0', async () => {
    const c = mk();
    const a = await c.llmSingleShot('openrouter');
    const b = await c.llmSingleShot('openrouter');
    expect(ctor).toHaveBeenCalledTimes(2);
    expect(ctor.mock.calls[0]![0]).toBe('fake-key');
    expect(ctor.mock.calls[0]![1]).toMatchObject({ maxRetries: 0 });
    expect(a).not.toBe(b);
  });

  it('AC-14 an injected override is returned unchanged', async () => {
    const fake = { id: 'fake' } as never;
    const c = mk({ llm: { openrouter: fake } });
    expect(await c.llmSingleShot('openrouter')).toBe(fake);
  });
});
