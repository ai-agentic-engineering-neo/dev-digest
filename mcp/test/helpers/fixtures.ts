import { readFileSync } from 'node:fs';

/** Reads test/fixtures/<name>.json (realistic API shapes, including fields the adapter strips). */
export function fixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(new URL(`../fixtures/${name}.json`, import.meta.url), 'utf8')) as T;
}

export interface RecordedCall {
  url: string;
  init: RequestInit;
}

export type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

/** A fetch stand-in that records every call and answers with `handler`. */
export function fakeFetch(handler: Handler) {
  const calls: RecordedCall[] = [];
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
