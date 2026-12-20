import { expect, it } from 'vitest';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';

it('authenticates a real Git clone without persisting credentials in the remote', async () => {
  // Minimal empty smart HTTP repository on loopback. No external GitLab or user PAT.
  const headers: (string | undefined)[] = [];
  const server = createServer((req, res) => {
    headers.push(req.headers.authorization);
    res.writeHead(200, { 'Content-Type': 'application/x-git-upload-pack-advertisement' });
    res.end('001e# service=git-upload-pack\n00000000');
  });
  const dir = await mkdtemp(join(tmpdir(), 'gitlab-clone-'));
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No port allocated');
    const baseUrl = 'http://127.0.0.1:' + address.port + '/gitlab';
    const git = new SimpleGitClient(dir, async () => 'fake-test-pat');
    const url = baseUrl + '/group/sub/project.git';
    const { path } = await git.clone({ baseUrl, owner: 'group/sub', name: 'project' }, url, { depth: 1 });
    const config = await readFile(join(path, '.git', 'config'), 'utf8');
    const auth = Buffer.from('oauth2:fake-test-pat').toString('base64');
    expect(headers).toContain('Basic ' + auth);
    expect(config).toContain(url);
    expect(config).not.toContain('fake-test-pat');
    expect(config).not.toContain(auth);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
});
