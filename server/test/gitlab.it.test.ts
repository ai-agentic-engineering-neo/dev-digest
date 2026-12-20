import { it, expect, vi } from 'vitest';
import { dockerAvailable, startPg } from './helpers/pg.js';
import { loadDiff } from '../src/modules/reviews/diff-loader.js';
import { ReviewRepository } from '../src/modules/reviews/repository.js';
import { seed } from '../src/db/seed.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

it.skipIf(!await dockerAvailable())('isolates GitHub and two GitLab installations through import, polling and detail', async () => {
  const pg = await startPg();
  const host = 'https://code.example:8443/team';
  const keys = new Map([['GITLAB_TOKEN', 'cloud']]);
  const git = new MockGitClient();
  await seed(pg.handle.db);
  const app = await buildApp({
    config: loadConfig({ NODE_ENV: 'test', GITLAB_URLS: host }),
    db: pg.handle.db,
    overrides: {
      git, github: new MockGitHubClient({ pulls: [] }),
      secrets: { get: async k => keys.get(k), set: async (k,v) => { keys.set(k,v); } },
    },
  });
  const m = {
    iid: 27, title: 'Test change', author: { username: 'pat' }, source_branch: 'fix',
    target_branch: 'trunk', sha: 'abc', diff_refs: { head_sha: 'abc' }, state: 'opened', created_at: '2026-01-01', updated_at: '2026-01-02',
  };
  const requests: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const token = new Headers(init.headers).get('PRIVATE-TOKEN');
    const expected = url.startsWith(host + '/api/v4/') ? 'local' : 'cloud';
    requests.push(token + ':' + expected);
    if (url.endsWith('/user')) return Response.json({ username: 'pat' });
    if (url.includes('/diffs?')) return Response.json([{ new_path: 'a.ts', old_path: 'a.ts', diff: '@@ -0,0 +1 @@\n+hi' }]);
    if (url.includes('/commits?')) return Response.json([]);
    if (url.includes('/merge_requests?')) return Response.json([m]);
    if (url.endsWith('/merge_requests/27')) return Response.json(m);
    return Response.json({ default_branch: 'trunk' });
  });
  try {
    const test = (instance: string) => app.inject({ method: 'POST', url: '/settings/test-connection',
      payload: { provider: 'gitlab', key: 'local', instance } });
    expect((await test('https://unknown.example')).json().ok).toBe(false);
    expect(requests).toHaveLength(0);
    expect((await test(host)).json().ok).toBe(true);
    const add = (base: string) => app.inject({ method: 'POST', url: '/repos', payload: { url: base + '/team/demo.git' } });
    const gh = (await add('https://github.com')).json();
    const cloud = (await add('https://gitlab.com')).json();
    const local = (await add(host)).json();
    expect(new Set([gh.id, cloud.id, local.id]).size).toBe(3);
    expect(gh.provider).toBe('github');
    expect(local).toMatchObject({ provider: 'gitlab', default_branch: 'trunk', base_url: host });
    expect((await add(host)).json().id).toBe(local.id);
    expect((await app.inject({ method: 'POST', url: '/repos/' + local.id + '/poll' })).json().synced).toBe(1);
    const [pr] = (await app.inject('/repos/' + local.id + '/pulls')).json();
    expect(pr.number).toBe(27);
    expect((await app.inject('/pulls/' + pr.id)).json().files[0].path).toBe('a.ts');
    const reviews = new ReviewRepository(pg.handle.db);
    const row = await reviews.getRepo(local.id);
    const pull = await reviews.getPull(row!.workspaceId, pr.id);
    const diff = await loadDiff(app.container, reviews, row!.workspaceId, pull!, row!);
    expect(diff.files[0]).toMatchObject({ path: 'a.ts', additions: 1 });
    expect((await app.inject('/repos/' + gh.id + '/pulls')).json()).toEqual([]);
    expect(new Set(requests)).toEqual(new Set(['local:local', 'cloud:cloud']));
  } finally {
    vi.unstubAllGlobals();
    await app.close();
    await pg.stop();
  }
});
