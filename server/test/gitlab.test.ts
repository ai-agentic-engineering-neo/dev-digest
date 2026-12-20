import { afterEach, expect, it, vi } from 'vitest';
import { GitLabClient } from '../src/adapters/gitlab/client.js';

const host = 'https://git.example:8443/source';
const repo = { owner: 'acme/dev', name: 'api.v2' };
const api = new GitLabClient(host, 'test');
const refs = { head_sha: 'head', base_sha: 'base', start_sha: 'start' };
const mr = { iid: 8, sha: 'head', diff_refs: refs, state: 'merged', author: {username:'dev'} };
const change = { new_path: 'new.ts', old_path: 'old.ts', diff: '@@ -1,2 +1,3 @@\n-old\n+one\n+two\n same' };
const root = { id: 42, author: {username:'a'}, body: 'ok', position: { ...refs, new_line: 2, new_path: change.new_path } };
const thread = { id: 'abc', notes: [root] };
afterEach(() => vi.unstubAllGlobals());

it('uses project-local IID, encoded namespaces, pagination and aggregate diff stats', async () => {
  const fetch = vi.fn(async (url: string) => {
    expect(url).toContain(host + '/api/v4/projects/acme%2Fdev%2Fapi.v2/merge_requests/8');
    if (url.includes('/commits?')) return Response.json([{ id:'head', message:'m', author_name:'dev' }]);
    if (url.includes('/diffs?')) return url.endsWith('page=1') ?
      Response.json([change], {headers:{'x-next-page':'2'}}) : Response.json([{...change,new_path:'b'}]);
    return Response.json(mr);
  });
  vi.stubGlobal('fetch', fetch);
  expect(await api.getPullRequest(repo,8)).toMatchObject({
    number:8, status:'merged', additions:4, deletions:2, files_count:2, commits:[{sha:'head'}],
  });
  expect(fetch).toHaveBeenCalledTimes(4);
});

it.each([
  ['LEFT',1,1,undefined], ['RIGHT',2,undefined,2], ['RIGHT',3,2,3],
] as const)('anchors %s line %i on renamed files', async (side,line,old_line,new_line) => {
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'POST') {
      expect(JSON.parse(String(init.body)).position).toEqual({
        ...refs, old_path: change.old_path, new_path: change.new_path, old_line, new_line, position_type:'text',
      });
      return Response.json(thread);
    }
    return Response.json(url.includes('/diffs?') ? [change] : mr);
  });
  vi.stubGlobal('fetch',fetch);
  await api.createReviewComment(repo,8,{side,line,path:change.new_path,commitId:'head',body:'ok'});
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('rejects stale heads before posting', async () => {
  const fetch = vi.fn(async (url:string) => Response.json(url.includes('/diffs?') ? [change] : mr));
  vi.stubGlobal('fetch',fetch);
  await expect(api.createReviewComment(repo,8,{line:2,path:change.new_path,commitId:'old',body:'ok'})).rejects.toThrow(/Refresh/);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('maps replies to the discussion root and uses the discussion id for writes', async () => {
  const reply = {id:43,author:{username:'b'},body:'reply'};
  vi.stubGlobal('fetch', async (url:string, init:RequestInit) => {
    if (init.method === 'POST') {
      expect(url).toMatch(/discussions\/abc\/notes$/);
      return Response.json(reply);
    }
    return Response.json(url.includes('/discussions?') ? [{ ...thread, notes:[root,reply] }] : mr);
  });
  const notes = await api.listReviewComments(repo,8);
  expect(notes[1]).toMatchObject({id:43,line:2,in_reply_to_id:42});
  expect(await api.createReviewComment(repo,8,{inReplyTo:42,commitId:'head',path:'new.ts',line:2,body:'reply'})).toEqual(notes[1]);
});
