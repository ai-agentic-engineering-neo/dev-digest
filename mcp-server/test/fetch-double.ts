import type { FetchLike } from '../src/api.js';

export type Handler = (req: { method: string; path: string; body: unknown }) => Response | unknown;

export interface FetchDouble {
  fetch: FetchLike;
  calls: { method: string; path: string; body: unknown }[];
  count(method: string, path: string): number;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/**
 * A route table instead of the network. Keys are "METHOD /path".
 * A handler may be a value (sent as 200 JSON), a Response, or a function returning either.
 * An unknown route answers 404 in the API error envelope.
 */
export function makeFetchDouble(
  routes: Record<string, Handler | unknown>,
): FetchDouble {
  const calls: FetchDouble['calls'] = [];
  const fetchImpl: FetchLike = async (input, init) => {
    const url = new URL(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method, path: url.pathname, body });
    const route = routes[`${method} ${url.pathname}`];
    if (route === undefined) {
      return jsonResponse({ error: { code: 'not_found', message: 'Route not found' } }, 404);
    }
    const out = typeof route === 'function' ? (route as Handler)({ method, path: url.pathname, body }) : route;
    return out instanceof Response ? out : jsonResponse(out);
  };
  return {
    fetch: fetchImpl,
    calls,
    count: (method, path) => calls.filter((c) => c.method === method && c.path === path).length,
  };
}
