import { describe, expect, it, vi } from 'vitest';
import { ApiError, ApiUnreachableError } from '../src/api/client.js';
import type { Agent, PullRef, Repo } from '../src/api/schemas.js';
import { ToolError } from '../src/errors.js';
import { LOOKUP_TTL_MS, mapApiError, Resolver, type ResolverApi } from '../src/resolve.js';

const REPO_ID = '11111111-1111-4111-8111-111111111111';
const SEC_ID = '33333333-3333-4333-8333-333333333333';
const repos: Repo[] = [{ id: REPO_ID, full_name: 'acme/web' }];
const pull: PullRef = { id: '22222222-2222-4222-8222-222222222222', repo_id: REPO_ID, number: 42, title: 'Add rate limiting' };
const agent = (id: string, name: string): Agent => ({ id, name, description: '', provider: 'openai', model: 'gpt-4.1', enabled: true });

function setup(over: Partial<{ repos: Repo[]; agents: Agent[]; pull: () => Promise<PullRef> }> = {}) {
  let now = 1_000_000;
  const api = {
    listRepos: vi.fn(async () => over.repos ?? repos),
    listAgents: vi.fn(async () => over.agents ?? [agent(SEC_ID, 'Security Reviewer')]),
    pullByNumber: vi.fn(over.pull ?? (async () => pull)),
  };
  const resolver = new Resolver({ api: api as unknown as ResolverApi, now: () => now });
  return { api, resolver, advance: (ms: number) => (now += ms) };
}

async function toolError(p: Promise<unknown>): Promise<ToolError> {
  const err = await p.catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ToolError);
  return err as ToolError;
}

describe('resolveRepo', () => {
  it('returns the repo for an exact full_name, case-insensitive as a fallback', async () => {
    const { resolver } = setup();
    expect(await resolver.resolveRepo('acme/web')).toEqual(repos[0]);
    expect(await resolver.resolveRepo('Acme/Web')).toEqual(repos[0]);
  });

  it.each(['acme', 'acme/web/x', 'acme web', ''])('E2 for %j without an API call', async (bad) => {
    const { resolver, api } = setup();
    const err = await toolError(resolver.resolveRepo(bad));
    expect(err.message).toBe("repo must be 'owner/name', e.g. 'acme/web'.");
    expect(api.listRepos).not.toHaveBeenCalled();
  });

  it('E3 lists at most 20 known repos', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: `id-${i}`, full_name: `acme/r${i}` }));
    const { resolver } = setup({ repos: many });
    const err = await toolError(resolver.resolveRepo('acme/missing'));
    expect(err.message).toMatch(/^Repo 'acme\/missing' is not added to DevDigest\. Known repos: /);
    expect(err.message).toContain('acme/r19');
    expect(err.message).not.toContain('acme/r20,');
    expect(err.message).not.toMatch(/acme\/r2[0-4]\b/);
    expect(err.message).toContain('(+5 more)');
    expect(err.next).toBe('Add it in the web UI (Add repository).');
  });

  it('E3 says (none) when no repo is added', async () => {
    const { resolver } = setup({ repos: [] });
    expect((await toolError(resolver.resolveRepo('acme/web'))).message).toContain('Known repos: (none).');
  });

  it('serves hits from the cache and refetches after the TTL', async () => {
    const { resolver, api, advance } = setup();
    await resolver.resolveRepo('acme/web');
    await resolver.resolveRepo('acme/web');
    expect(api.listRepos).toHaveBeenCalledTimes(1);
    advance(LOOKUP_TTL_MS);
    await resolver.resolveRepo('acme/web');
    expect(api.listRepos).toHaveBeenCalledTimes(2);
  });

  it('refetches once on a cached miss (repo added since the last fetch)', async () => {
    const { resolver, api } = setup();
    await resolver.resolveRepo('acme/web');
    api.listRepos.mockResolvedValueOnce([...repos, { id: 'new', full_name: 'acme/api' }]);
    expect((await resolver.resolveRepo('acme/api')).id).toBe('new');
    expect(api.listRepos).toHaveBeenCalledTimes(2);
  });
});

describe('resolvePr', () => {
  it('caches the PR id per (repo, number)', async () => {
    const { resolver, api } = setup();
    expect(await resolver.resolvePr(REPO_ID, 'acme/web', 42)).toEqual(pull);
    await resolver.resolvePr(REPO_ID, 'acme/web', 42);
    expect(api.pullByNumber).toHaveBeenCalledTimes(1);
    expect(api.pullByNumber).toHaveBeenCalledWith(REPO_ID, 42);
  });

  it('E4 on 404, without caching the miss', async () => {
    const { resolver, api } = setup({
      pull: async () => {
        throw new ApiError(404, 'NOT_FOUND', 'Pull request not found');
      },
    });
    const err = await toolError(resolver.resolvePr(REPO_ID, 'acme/web', 7));
    expect(err.message).toBe('PR #7 is not imported for acme/web.');
    expect(err.next).toBe(
      "Open the repo's Pull Requests page in the web UI (it imports open PRs when a GitHub token is set in Settings), then retry.",
    );
    api.pullByNumber.mockResolvedValueOnce(pull);
    expect(await resolver.resolvePr(REPO_ID, 'acme/web', 7)).toEqual(pull);
    expect(api.pullByNumber).toHaveBeenCalledTimes(2);
  });

  it('forgetPr clears the cached id so the next call asks the API again', async () => {
    const { resolver, api } = setup();
    await resolver.resolvePr(REPO_ID, 'acme/web', 42);
    resolver.forgetPr(REPO_ID, 42);
    await resolver.resolvePr(REPO_ID, 'acme/web', 42);
    expect(api.pullByNumber).toHaveBeenCalledTimes(2);
  });
});

describe('resolveAgent', () => {
  const twins = [agent(SEC_ID, 'Security Reviewer'), agent('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'security reviewer')];

  it('matches a uuid', async () => {
    const { resolver } = setup();
    expect((await resolver.resolveAgent(SEC_ID.toUpperCase())).id).toBe(SEC_ID);
  });

  it('matches a name case-insensitively', async () => {
    const { resolver } = setup();
    expect((await resolver.resolveAgent('  security REVIEWER ')).id).toBe(SEC_ID);
  });

  it('prefers the exact-case name when two differ only in case', async () => {
    const { resolver } = setup({ agents: twins });
    expect((await resolver.resolveAgent('security reviewer')).id).toBe('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  });

  it('E5 when nothing matches', async () => {
    const { resolver } = setup();
    const err = await toolError(resolver.resolveAgent('Perf'));
    expect(err.message).toBe("Agent 'Perf' not found.");
    expect(err.next).toBe('Call list_agents for valid names or ids.');
  });

  it('E6 lists the ids when several agents match', async () => {
    const { resolver } = setup({ agents: twins });
    const err = await toolError(resolver.resolveAgent('SECURITY REVIEWER'));
    expect(err.message).toBe(`Several agents are named 'SECURITY REVIEWER': ${SEC_ID}, aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.`);
    expect(err.next).toBe('Pass one of these ids as agent.');
  });

  it('caches agents for the TTL', async () => {
    const { resolver, api, advance } = setup();
    await resolver.resolveAgent(SEC_ID);
    await resolver.resolveAgent('Security Reviewer');
    expect(api.listAgents).toHaveBeenCalledTimes(1);
    advance(LOOKUP_TTL_MS - 1);
    await resolver.resolveAgent(SEC_ID);
    expect(api.listAgents).toHaveBeenCalledTimes(1);
    advance(1);
    await resolver.resolveAgent(SEC_ID);
    expect(api.listAgents).toHaveBeenCalledTimes(2);
  });
});

describe('API error mapping', () => {
  it('E1 names the configured URL', async () => {
    const { resolver, api } = setup();
    api.listRepos.mockRejectedValueOnce(new ApiUnreachableError('http://127.0.0.1:3001', 'network'));
    const err = await toolError(resolver.resolveRepo('acme/web'));
    expect(err.message).toBe('DevDigest API is not reachable at http://127.0.0.1:3001.');
    expect(err.next).toBe('Start it from the repo root with ./scripts/dev.sh, then retry.');
  });

  it('E429', async () => {
    const { resolver, api } = setup();
    api.listAgents.mockRejectedValueOnce(new ApiError(429, 'RATE_LIMITED', 'Rate limit exceeded'));
    const err = await toolError(resolver.resolveAgent('x'));
    expect(err.message).toBe('Rate limited by the DevDigest API.');
    expect(err.next).toBe('Wait about 60 s before retrying; do not retry in a loop.');
  });

  it('E5xx truncates the message to 200 chars', async () => {
    const { resolver } = setup({
      pull: async () => {
        throw new ApiError(500, 'INTERNAL', 'x'.repeat(500));
      },
    });
    const err = await toolError(resolver.resolvePr(REPO_ID, 'acme/web', 42));
    expect(err.message).toMatch(/^DevDigest API error INTERNAL: x+…\.$/);
    expect(err.message.length).toBe('DevDigest API error INTERNAL: '.length + 200 + 1);
    expect(err.next).toBe('Retry once; if it repeats, check the API terminal.');
  });

  it('leaves non-API errors untouched', () => {
    const abort = new Error('aborted');
    expect(mapApiError(abort)).toBe(abort);
    const tool = new ToolError('a.', 'b.');
    expect(mapApiError(tool)).toBe(tool);
  });
});
