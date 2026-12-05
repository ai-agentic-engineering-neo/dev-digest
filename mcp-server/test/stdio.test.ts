import { describe, it, expect, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LATEST_PROTOCOL_VERSION } from '@modelcontextprotocol/sdk/types.js';

const pkg = path.resolve(__dirname, '..');
const bin = path.join(pkg, 'bin/devdigest-mcp.mjs');
// The bin loads the contract files as ESM only when server/package.json
// ("type": "module") is beside them; tsx maps their `zod` import to this
// package through the tsconfig paths, so server/node_modules is not needed.
const hasServerPackage = existsSync(path.join(pkg, '../server/package.json'));

describe.skipIf(!hasServerPackage)('devdigest-mcp over stdio', () => {
  let child: ChildProcess | undefined;
  afterAll(() => child?.kill());

  it('answers initialize from a foreign cwd and writes only JSON-RPC to stdout', async () => {
    child = spawn(process.execPath, [bin], {
      cwd: os.tmpdir(),
      // Nothing listens on port 9: the server must start without calling the API.
      env: { ...process.env, DEVDIGEST_API_URL: 'http://127.0.0.1:9' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stdin!.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 't', version: '0' } },
      }) + '\n',
    );
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no initialize response; stdout: ${stdout}`)), 15_000);
      const poll = setInterval(() => {
        if (stdout.includes('\n')) {
          clearTimeout(timer);
          clearInterval(poll);
          resolve();
        }
      }, 50);
    });
    // Give a stray write after the response a moment to show up.
    await new Promise((r) => setTimeout(r, 300));

    const lines = stdout.split('\n').filter((l) => l.length > 0);
    const parsed = lines.map((l) => JSON.parse(l) as { id?: number; result?: Record<string, unknown> });
    const first = parsed[0]!;
    expect(first.id).toBe(1);
    expect((first.result!.serverInfo as { name: string }).name).toBe('devdigest');
    expect(first.result!.instructions).toEqual(expect.any(String));
  }, 20_000);
});
