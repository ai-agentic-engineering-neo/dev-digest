// Smoke test of the real stdio entry (dist/index.js) over raw JSON-RPC lines, so every byte on stdout is checked.
// beforeAll compiles src/ into dist/ (tsconfig.build.json) so the test never runs a stale build; it needs no running
// API: DEVDIGEST_API_URL points at port 9 on loopback, where nothing listens.
import { type ChildProcessWithoutNullStreams, execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

const PKG_DIR = fileURLToPath(new URL('..', import.meta.url));
const ENTRY = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const UNREACHABLE_API = 'http://127.0.0.1:9';

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: number;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

interface ToolResult {
  isError?: boolean;
  content: { type: string; text: string }[];
}

class StdioProcess {
  readonly child: ChildProcessWithoutNullStreams;
  readonly stdoutLines: string[] = [];
  stderr = '';
  private buffer = '';
  private nextId = 1;
  private readonly waiting = new Map<number, (msg: JsonRpcResponse) => void>();
  readonly exited: Promise<number | null>;

  constructor(env: Record<string, string>) {
    this.child = spawn(process.execPath, [ENTRY], {
      cwd: PKG_DIR,
      env: { PATH: process.env.PATH ?? '', ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.exited = new Promise((resolve) => this.child.once('exit', (code) => resolve(code)));
    this.child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      this.stderr += chunk;
    });
    this.child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      this.buffer += chunk;
      let newline = this.buffer.indexOf('\n');
      while (newline !== -1) {
        const line = this.buffer.slice(0, newline);
        this.buffer = this.buffer.slice(newline + 1);
        this.stdoutLines.push(line);
        this.dispatch(line);
        newline = this.buffer.indexOf('\n');
      }
    });
  }

  private dispatch(line: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(line);
    } catch {
      return; // asserted separately: every stdout line must parse
    }
    if (typeof msg === 'object' && msg !== null && 'id' in msg && typeof msg.id === 'number') {
      this.waiting.get(msg.id)?.(msg as JsonRpcResponse);
      this.waiting.delete(msg.id);
    }
  }

  private send(message: Record<string, unknown>): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  request(method: string, params: Record<string, unknown> = {}): Promise<JsonRpcResponse> {
    const id = this.nextId++;
    const response = new Promise<JsonRpcResponse>((resolve) => this.waiting.set(id, resolve));
    this.send({ id, method, params });
    return response;
  }

  notify(method: string): void {
    this.send({ method });
  }

  async initialize(): Promise<JsonRpcResponse> {
    const response = await this.request('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'devdigest-mcp-smoke', version: '0.0.0' },
    });
    this.notify('notifications/initialized');
    return response;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const response = await this.request('tools/call', { name, arguments: args });
    expect(response.error).toBeUndefined();
    return response.result as unknown as ToolResult;
  }

  /** Resolves with the exit code, or rejects when the process is still alive after `ms`. */
  exitWithin(ms: number): Promise<number | null> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`process still running after ${ms} ms`)), ms);
      void this.exited.then((code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
  }
}

let proc: StdioProcess | undefined;

beforeAll(() => {
  const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
  execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], { cwd: PKG_DIR, stdio: 'pipe' });
}, 120_000);

afterEach(() => {
  if (proc && proc.child.exitCode === null && proc.child.signalCode === null) proc.child.kill('SIGKILL');
  proc = undefined;
});

describe('stdio entry (dist/index.js)', () => {
  it('serves initialize and the 5 tools, keeps stdout protocol-only and exits 0 when stdin closes', async () => {
    proc = new StdioProcess({ DEVDIGEST_API_URL: UNREACHABLE_API });

    const init = await proc.initialize();
    expect(init.error).toBeUndefined();
    expect(init.result).toMatchObject({ serverInfo: { name: 'devdigest' } });

    const list = await proc.request('tools/list');
    const tools = (list.result?.tools ?? []) as { name: string }[];
    expect(tools.map((t) => t.name).sort()).toEqual(
      ['get_blast_radius', 'get_conventions', 'get_findings', 'list_agents', 'run_agent_on_pr'].sort(),
    );

    const stub = await proc.callTool('get_blast_radius', { repo: 'acme/web', pr: 1 });
    expect(stub.isError).toBe(true);

    // E1: the API is not running → the error names the command that starts it.
    const agents = await proc.callTool('list_agents', {});
    expect(agents.isError).toBe(true);
    expect(agents.content.map((c) => c.text).join('\n')).toContain('./scripts/dev.sh');

    proc.child.stdin.end();
    expect(await proc.exitWithin(2_000)).toBe(0);

    expect(proc.stdoutLines.length).toBeGreaterThanOrEqual(4);
    for (const line of proc.stdoutLines) {
      const msg = JSON.parse(line) as { jsonrpc?: unknown };
      expect(msg.jsonrpc).toBe('2.0');
    }
    // Logs went to stderr instead.
    expect(proc.stderr).toContain('[devdigest-mcp] info:');
  });

  it('exits 1 with a stderr message naming DEVDIGEST_API_URL when the config is invalid', async () => {
    proc = new StdioProcess({ DEVDIGEST_API_URL: 'http://example.com' });

    expect(await proc.exitWithin(5_000)).toBe(1);
    expect(proc.stderr).toContain('DEVDIGEST_API_URL');
    expect(proc.stdoutLines).toEqual([]);
  });

  it('exits 0 on SIGTERM', async () => {
    proc = new StdioProcess({ DEVDIGEST_API_URL: UNREACHABLE_API });
    await proc.initialize();

    proc.child.kill('SIGTERM');
    expect(await proc.exitWithin(2_000)).toBe(0);
  });
});
