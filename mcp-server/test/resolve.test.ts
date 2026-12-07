import { describe, expect, it } from 'vitest';
import { DevDigestApi } from '../src/api.js';
import { Resolver } from '../src/resolve.js';
import { makeFetchDouble } from './fetch-double.js';

const repos = [
  { id: 'r1', full_name: 'acme/api' },
  { id: 'r2', full_name: 'acme/web' },
];
const agents = [
  { id: 'a1', name: 'General Reviewer', provider: 'openai', model: 'm', enabled: true },
  { id: 'a2', name: 'Security Reviewer', provider: 'openai', model: 'm', enabled: true },
];

function setup(extra: Record<string, unknown> = {}) {
  const d = makeFetchDouble({
    'GET /repos': repos,
    'GET /agents': agents,
    'GET /repos/r1/pulls': [
      { id: 'p1', number: 1 },
      { id: 'p3', number: 3 },
    ],
    ...extra,
  });
  return { d, resolver: new Resolver(new DevDigestApi({ baseUrl: 'http://localhost:3001', fetch: d.fetch })) };
}

describe('Resolver', () => {
  it('finds a repo case-insensitively', async () => {
    const { resolver } = setup();
    expect((await resolver.repo('ACME/Api')).id).toBe('r1');
  });

  it('lists imported repos for an unknown repo', async () => {
    const { resolver } = setup();
    await expect(resolver.repo('x/y')).rejects.toThrow(
      "Repository 'x/y' is not imported in DevDigest. Imported: acme/api, acme/web.",
    );
  });

  it('lists known PR numbers for an unknown PR', async () => {
    const { resolver } = setup();
    await expect(resolver.pull('acme/api', 99)).rejects.toThrow(
      'PR #99 is not in DevDigest for acme/api. Known PRs: #3, #1.',
    );
  });

  it('caps the known PR list at 20', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, number: i + 1 }));
    const { resolver } = setup({ 'GET /repos/r1/pulls': many });
    const err = await resolver.pull('acme/api', 999).catch((e: Error) => e);
    expect((err as Error).message.match(/#\d+/g)).toHaveLength(21); // "#999" + 20 known
  });

  it('caches a PR lookup: the second call does not hit /pulls again', async () => {
    const { d, resolver } = setup();
    await resolver.pull('acme/api', 3);
    const again = await resolver.pull('acme/api', 3);
    expect(again.prId).toBe('p3');
    expect(d.count('GET', '/repos/r1/pulls')).toBe(1);
    expect(d.count('GET', '/repos')).toBe(1);
  });

  it('does not cache a miss', async () => {
    const { d, resolver } = setup();
    await resolver.pull('acme/api', 99).catch(() => undefined);
    await resolver.pull('acme/api', 99).catch(() => undefined);
    expect(d.count('GET', '/repos/r1/pulls')).toBe(2);
  });

  it('resolves an agent by id first, then by name', async () => {
    const { resolver } = setup();
    expect((await resolver.agent('a2')).name).toBe('Security Reviewer');
    expect((await resolver.agent('security reviewer')).id).toBe('a2');
  });

  it('lists agent names for an unknown agent', async () => {
    const { resolver } = setup();
    await expect(resolver.agent('Nope')).rejects.toThrow(
      "Agent 'Nope' not found. Available: General Reviewer, Security Reviewer. Call list_agents for ids.",
    );
  });

  it('rejects an ambiguous agent name and lists ids', async () => {
    const dup = [...agents, { id: 'a3', name: 'general reviewer', provider: 'x', model: 'm', enabled: true }];
    const { resolver } = setup({ 'GET /agents': dup });
    await expect(resolver.agent('General Reviewer')).rejects.toThrow(/ambiguous.*a1.*a3/);
  });
});
