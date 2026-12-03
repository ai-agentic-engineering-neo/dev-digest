/**
 * Test harness: SDK Client <-> InMemoryTransport <-> createServer, with a fake
 * `fetchImpl` (in-memory route table + call log) and a fake clock. No network.
 */
import { expect, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { DevDigestApi } from '../../src/api/client.js';
import { createServer } from '../../src/server.js';

export const API_URL = 'http://api.test';
export const RUN_ID = '3f1c2b4e-8a5d-4c1e-9b7a-1d2e3f4a5b6c';
export const REPO_ID = 'repo-1';
export const PR_ID = 'pr-1';
export const AGENT_ID = 'agent-1';

export interface FakeReply {
  status?: number;
  body?: unknown;
}
export interface FakeRequest {
  method: string;
  path: string;
  body: unknown;
}
export type Handler = FakeReply | ((req: FakeRequest) => FakeReply | Promise<FakeReply>);
/** Routes keyed `"GET /agents"`; a missing key answers 404. */
export type Routes = Record<string, Handler>;

/** Replies in order; the last one repeats. */
export function seq(...replies: FakeReply[]): Handler {
  let i = 0;
  return () => replies[Math.min(i++, replies.length - 1)]!;
}

export function envelope(status: number, code: string, message: string): FakeReply {
  return { status, body: { error: { code, message } } };
}

// ---- fixtures (shapes follow @devdigest/shared) ----

export function agent(over: Record<string, unknown> = {}) {
  return {
    id: AGENT_ID,
    name: 'Security Reviewer',
    description: 'Finds security bugs. Second sentence is dropped.',
    provider: 'anthropic',
    model: 'claude-x',
    enabled: true,
    ...over,
  };
}
export const repo = (over: Record<string, unknown> = {}) => ({
  id: REPO_ID,
  owner: 'acme',
  name: 'payments-api',
  full_name: 'acme/payments-api',
  ...over,
});
export const pull = (over: Record<string, unknown> = {}) => ({ id: PR_ID, number: 482, title: 'Add refunds', ...over });

export function finding(over: Record<string, unknown> = {}) {
  return {
    id: 'f-1',
    severity: 'WARNING',
    category: 'bug',
    title: 'A finding',
    file: 'src/a.ts',
    start_line: 10,
    end_line: 12,
    rationale: 'First sentence of the rationale. Second sentence that is dropped from the message.',
    suggestion: null,
    confidence: 0.8,
    review_id: 'rev-1',
    accepted_at: null,
    dismissed_at: null,
    ...over,
  };
}

export function runResult(opts: {
  status?: string | null;
  error?: string | null;
  findings?: unknown[];
  review?: Record<string, unknown> | null;
  prId?: string | null;
} = {}) {
  const status = opts.status === undefined ? 'done' : opts.status;
  const findings = opts.findings ?? [];
  const review =
    opts.review !== undefined
      ? opts.review
      : status === 'done'
        ? {
            id: 'rev-1',
            pr_id: PR_ID,
            agent_id: AGENT_ID,
            run_id: RUN_ID,
            agent_name: 'Security Reviewer',
            kind: 'review',
            verdict: 'request_changes',
            summary: 'Summary of the review.',
            score: 55,
            model: 'claude-x',
            created_at: '2026-12-02T10:00:00Z',
            findings,
          }
        : null;
  return {
    run: {
      run_id: RUN_ID,
      agent_id: AGENT_ID,
      agent_name: 'Security Reviewer',
      provider: 'anthropic',
      model: 'claude-x',
      status,
      error: opts.error ?? null,
      duration_ms: null,
      tokens_in: null,
      tokens_out: null,
      findings_count: null,
      grounding: null,
      ran_at: null,
      score: null,
      blockers: null,
      pr_id: opts.prId === undefined ? PR_ID : opts.prId,
    },
    review,
  };
}

export const startReplies: Routes = {
  'POST /pulls/pr-1/review': {
    body: { pr_id: PR_ID, runs: [{ run_id: RUN_ID, agent_id: AGENT_ID, agent_name: 'Security Reviewer' }], reviews: [] },
  },
};

/** agents + repos + pulls + start, so a test only adds `GET /runs/:id`. */
export function runRoutes(extra: Routes = {}): Routes {
  return {
    'GET /agents': { body: [agent()] },
    'GET /repos': { body: [repo()] },
    'GET /repos/repo-1/pulls': { body: [pull()] },
    ...startReplies,
    ...extra,
  };
}

// ---- harness ----

export interface ToolText {
  text: string;
  isError: boolean;
}

export interface Harness {
  client: Client;
  calls: FakeRequest[];
  /** Fake clock (ms) advanced only by `sleep`. */
  clock: { now: number };
  sleep: ReturnType<typeof vi.fn>;
  call(name: string, args?: Record<string, unknown>, opts?: Parameters<Client['callTool']>[2]): Promise<ToolText>;
  close(): Promise<void>;
}

export interface HarnessOptions {
  routes: Routes;
  homeDir?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export async function setup(opts: HarnessOptions): Promise<Harness> {
  const calls: FakeRequest[] = [];
  const clock = { now: 1_000_000 };
  const fetchImpl: typeof fetch =
    opts.fetchImpl ??
    (async (input, init) => {
      const url = String(input);
      const path = url.slice(API_URL.length);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      const req: FakeRequest = { method, path, body };
      calls.push(req);
      const handler = opts.routes[`${method} ${path}`];
      const reply: FakeReply = handler
        ? typeof handler === 'function'
          ? await handler(req)
          : handler
        : envelope(404, 'not_found', 'no route');
      return new Response(JSON.stringify(reply.body ?? null), {
        status: reply.status ?? 200,
        headers: { 'content-type': 'application/json' },
      });
    });
  const sleep = vi.fn(
    opts.sleep ??
      (async (ms: number) => {
        clock.now += ms;
      }),
  );
  const server = createServer({
    api: new DevDigestApi({ baseUrl: API_URL, fetchImpl }),
    apiUrl: API_URL,
    homeDir: opts.homeDir ?? '/Users/x',
    now: () => clock.now,
    sleep,
  });
  const client = new Client({ name: 'test-client', version: '0' });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverT), client.connect(clientT)]);

  return {
    client,
    calls,
    clock,
    sleep,
    async call(name, args = {}, callOpts) {
      const res = await client.callTool({ name, arguments: args }, undefined, callOpts);
      // Revision 2: text-only responses, never structuredContent.
      expect(res.structuredContent).toBeUndefined();
      const content = res.content as { type: string; text: string }[];
      expect(content).toHaveLength(1);
      expect(content[0]!.type).toBe('text');
      return { text: content[0]!.text, isError: res.isError === true };
    },
    async close() {
      await client.close();
      await server.close();
    },
  };
}
