import { describe, it, expect } from 'vitest';
import type { StructuredRequest } from '@devdigest/shared';
import { MockLLMProvider } from '../../server/src/adapters/mocks.js';
import { classifyIntent } from '../src/index.js';

const classification = {
  summary: 'Adds rate limiting to the public API.',
  in_scope: ['rate limiter middleware'],
  out_of_scope: ['auth'],
  confidence: 'medium',
  missing_context: [],
};

describe('classifyIntent (stub LLM)', () => {
  const input = {
    title: 'Add rate limiting',
    description: null,
    files: [{ path: 'src/limiter.ts', additions: 40, deletions: 0, hunkHeaders: ['@@ -0,0 +1,40 @@'] }],
  };

  it('makes one structured call with the IntentClassification schema and opts into require_parameters', async () => {
    const llm = new MockLLMProvider('openai', { structuredBySchema: { IntentClassification: classification } });
    const res = await classifyIntent({ llm, model: 'google/gemini-2.5-flash-lite', input, sessionId: 's1' });

    expect(llm.calls).toHaveLength(1);
    const req = llm.calls[0]!.req as StructuredRequest<unknown>;
    expect(req.schemaName).toBe('IntentClassification');
    expect(req.model).toBe('google/gemini-2.5-flash-lite');
    expect(req.requireParameters).toBe(true);
    expect(req.maxRetries).toBe(1);
    expect(req.sessionId).toBe('s1');
    expect(req.messages[0]!.role).toBe('system');

    expect(res.data).toEqual(classification);
    expect(res).toMatchObject({ tokensIn: 100, tokensOut: 50, costUsd: 0.001, attempts: 1 });
    expect(res.parts.map((p) => p.name)).toEqual(['system', 'title', 'description', 'files']);
  });

  it('lets the caller override retries and require_parameters', async () => {
    const llm = new MockLLMProvider('openai', { structuredBySchema: { IntentClassification: classification } });
    await classifyIntent({ llm, model: 'm', input, maxRetries: 0, requireParameters: false });
    const req = llm.calls[0]!.req as StructuredRequest<unknown>;
    expect(req.maxRetries).toBe(0);
    expect(req.requireParameters).toBe(false);
    expect('sessionId' in req).toBe(false);
  });

  it('rejects model output outside the schema (no silent coercion)', async () => {
    const llm = new MockLLMProvider('openai', {
      structuredBySchema: { IntentClassification: { ...classification, confidence: 'certain' } },
    });
    await expect(classifyIntent({ llm, model: 'm', input })).rejects.toThrow();
  });
});
