import { afterEach, describe, expect, it } from 'vitest';
import { agent, pull, repo, setup, type Harness } from './helpers/fake-api.js';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

describe('list_agents', () => {
  it('lists agents with id, provider/model, enabled state and a one-sentence description', async () => {
    h = await setup({
      routes: {
        'GET /agents': {
          body: [agent(), agent({ id: 'agent-2', name: 'Style Bot', enabled: false, description: 'x'.repeat(300) })],
        },
      },
    });
    const r = await h.call('list_agents');
    expect(r.isError).toBe(false);
    expect(r.text).toContain('Security Reviewer (id agent-1, anthropic/claude-x, enabled) — Finds security bugs.');
    expect(r.text).not.toContain('Second sentence');
    expect(r.text).toContain('Style Bot (id agent-2, anthropic/claude-x, disabled)');
    // description is clipped (<= 120 chars + ellipsis)
    const styleLine = r.text.split('\n').find((l) => l.includes('Style Bot'))!;
    expect(styleLine.split('— ')[1]!.length).toBeLessThanOrEqual(120);
  });

  it('an empty list is a normal result that says where to create an agent', async () => {
    h = await setup({ routes: { 'GET /agents': { body: [] } } });
    const r = await h.call('list_agents');
    expect(r.isError).toBe(false);
    expect(r.text).toContain('No agents configured');
    expect(r.text).toContain('DevDigest UI');
  });
});

describe('get_blast_radius', () => {
  it('returns the blast map of a PR with callers, counts and wrapped data', async () => {
    h = await setup({
      routes: {
        'GET /repos': { body: [repo()] },
        'GET /repos/repo-1/pulls': { body: [pull()] },
        'GET /pulls/pr-1': { body: { number: 482 } },
        'GET /pulls/pr-1/blast': {
          body: {
            changed_symbols: [{ name: 'charge', file: 'src/pay.ts', kind: 'function' }],
            downstream: [
              {
                symbol: 'charge',
                callers: [
                  { name: 'checkout', file: 'src/a.ts', line: 10, depth: 1, via: 'charge' },
                  { name: 'pay', file: 'src/b.ts', line: 20, depth: 1, via: 'charge' },
                ],
                endpoints_affected: ['POST /pay'],
                crons_affected: [],
                rank: 0.5,
              },
            ],
            summary: '1 symbol changed → 2 callers, 1 endpoint, 0 crons',
            stats: { symbols: 1, callers: 2, indirect_callers: 0, endpoints: 1, crons: 0 },
            degraded: false,
            reason: null,
            ref: 'abcdef1234567890',
            max_callers_per_symbol: 20,
            max_depth: 2,
            facts_by_file: {},
          },
        },
      },
    });
    const r = await h.call('get_blast_radius', { repo: 'acme/payments-api', pr: 482 });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('2 callers');
    expect(r.text).toContain('src/a.ts:10');
    expect(r.text).toContain('<devdigest-data kind="blast-radius"');
  });
});
