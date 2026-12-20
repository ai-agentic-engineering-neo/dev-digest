import { expect, it } from 'vitest';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';
import { parseRepoUrl } from '../src/modules/repos/helpers.js';
import { loadConfig } from '../src/platform/config.js';

const host = 'https://git.example:8443/source';
const repo = { owner: 'acme/dev', name: 'api.v2' };

it('matches the configured installation prefix and isolates clone paths', () => {
  const urls = loadConfig({ GITLAB_URLS: host + '/' }).gitlabUrls;
  expect(parseRepoUrl(host + '/acme/dev/api.v2.git', urls)).toEqual({ baseUrl: host, ...repo });
  expect(parseRepoUrl('https://github.com/team/api.git')).toMatchObject({ owner: 'team', name: 'api' });
  for (const url of ['https://gitlab.com.evil/a/b', 'https://user@gitlab.com/a/b', host + '2/a/b',
    host + '/a/../b/c', host + '/a/%2e%2e/c', host + '/a/b/-/merge_requests/5'])
    expect(() => parseRepoUrl(url, urls)).toThrow();
  const git = new SimpleGitClient('workspace');
  const paths = [host,'https://github.com','https://gitlab.com'].map(baseUrl => git.clonePathFor({ ...repo, baseUrl }));
  expect(new Set(paths).size).toBe(3);
});
