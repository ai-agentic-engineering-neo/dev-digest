// A fake DevDigest API: a fetch stand-in routed by "METHOD /path[?query]" that records every call, wrapped in a
// real DevDigestApi so tool tests exercise the boundary schemas too.
import { DevDigestApi } from '../../src/api/client.js';
import type { McpConfig } from '../../src/config.js';
import { fixture, json } from './fixtures.js';

export const API_URL = 'http://127.0.0.1:3001';
export const REPO_ID = '11111111-1111-4111-8111-111111111111';
export const PR_ID = '22222222-2222-4222-8222-222222222222';
export const AGENT_ID = '33333333-3333-4333-8333-333333333333';
export const RUN_ID = '55555555-5555-4555-8555-555555555555';

export interface ApiCall {
  method: string;
  path: string;
  /** Path plus query string, e.g. "/pulls/x/reviews?latest=per-agent". */
  target: string;
  body: unknown;
}

export type ReplyFn = (call: ApiCall) => Response | Promise<Response>;
/** A reply: a JSON body (status 200) or a function building the Response (may throw to simulate a network error). */
export type Reply = ReplyFn | object;

/** Replies used in order, one per call; the last one repeats. */
export class Sequence {
  constructor(readonly replies: Reply[]) {}
}
export const seq = (...replies: Reply[]) => new Sequence(replies);

/** `METHOD /path[?query]` → reply or sequence. A path with a query matches only that query. */
export type Routes = Record<string, Reply | Sequence>;

export function status(code: number, errorCode = `HTTP_${code}`, message = `status ${code}`): ReplyFn {
  return () => json({ error: { code: errorCode, message } }, code);
}

export function networkError(): ReplyFn {
  return () => {
    throw new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
  };
}

/** Routes for one imported repo/PR/agent with a finished run and its review (fixtures in test/fixtures). */
export function defaultRoutes(): Routes {
  return {
    'GET /repos': fixture<object>('repos'),
    [`GET /repos/${REPO_ID}/pulls/by-number/42`]: fixture<object>('pull-ref'),
    'GET /agents': fixture<object>('agents'),
    [`POST /pulls/${PR_ID}/review`]: fixture<object>('review-run'),
    [`GET /pulls/${PR_ID}/runs`]: fixture<object>('runs'),
    [`GET /pulls/${PR_ID}/reviews?latest=per-agent`]: fixture<object>('reviews'),
    [`GET /pulls/${PR_ID}/reviews`]: fixture<object>('reviews'),
    [`GET /repos/${REPO_ID}/conventions`]: fixture<object>('conventions'),
    [`POST /runs/${RUN_ID}/cancel`]: { ok: true },
  };
}

export function testConfig(over: Partial<McpConfig> = {}): McpConfig {
  return { apiUrl: API_URL, maxWaitMs: 600_000, pollMs: 3_000, httpTimeoutMs: 5_000, ...over };
}

export function fakeApi(overrides: Routes = {}) {
  const routes: Routes = { ...defaultRoutes(), ...overrides };
  const queues = new Map<string, Reply[]>();
  const calls: ApiCall[] = [];

  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = (init.method ?? 'GET').toUpperCase();
    const call: ApiCall = {
      method,
      path: url.pathname,
      target: `${url.pathname}${url.search}`,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);

    // Exact target (path + query) first, then the bare path for any query.
    const key = [`${method} ${call.target}`, `${method} ${call.path}`].find((k) => k in routes);
    if (key === undefined) return json({ error: { code: 'NOT_FOUND', message: `no fake route for ${method} ${call.target}` } }, 404);
    const reply = next(key);
    return typeof reply === 'function' ? reply(call) : json(reply);
  }) as typeof globalThis.fetch;

  function next(key: string): Reply {
    const route = routes[key]!;
    if (!(route instanceof Sequence)) return route;
    let queue = queues.get(key);
    if (!queue) queues.set(key, (queue = [...route.replies]));
    return queue.length > 1 ? queue.shift()! : queue[0]!;
  }

  const api = new DevDigestApi({ baseUrl: API_URL, fetch, timeoutMs: 5_000 });
  /** Calls matching `METHOD /path` (query ignored) or `METHOD /path?query` (exact). */
  const callsTo = (key: string) =>
    calls.filter((c) => `${c.method} ${c.target}` === key || `${c.method} ${c.path}` === key);
  return { api, calls, callsTo };
}
