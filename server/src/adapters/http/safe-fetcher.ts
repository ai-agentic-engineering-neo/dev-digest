import { request as httpsRequest, type RequestOptions } from 'node:https';
import type { IncomingMessage, ClientRequest } from 'node:http';
import { lookup as dnsLookup } from 'node:dns/promises';
import type { DocUrlFetcher, DocUrlResult, DocUrlFailureReason } from '../../modules/intent/ports.js';
import { isHostAllowed, isPublicAddress, validateUrl } from './ssrf-guard.js';
import { htmlToText } from './html-to-text.js';

export const MAX_REDIRECTS = 3;
export const FETCH_TIMEOUT_MS = 8_000;
export const MAX_BODY_BYTES = 512 * 1024;
const ALLOWED_TYPES = ['text/markdown', 'text/plain', 'text/html'];

export type LookupFn = (host: string) => Promise<{ address: string; family: number }[]>;
export type RequestFn = (
  options: RequestOptions,
  cb: (res: IncomingMessage) => void,
) => ClientRequest;

const defaultLookup: LookupFn = (host) => dnsLookup(host, { all: true, verbatim: true });

/** Drop an unwanted response: destroy the socket instead of draining it. */
function discard(res: IncomingMessage): void {
  res.on('error', () => {});
  res.destroy();
}

class Fail extends Error {
  constructor(readonly reason: DocUrlFailureReason) {
    super(reason);
  }
}

/**
 * https doc fetcher hardened against SSRF: allowlist, every resolved address
 * must be public, the socket is pinned to the validated IP (no second DNS
 * lookup, so no rebinding), redirects are followed manually and re-validated,
 * body and time are capped. Never logs URLs' query/fragment or bodies.
 */
export class SafeDocUrlFetcher implements DocUrlFetcher {
  constructor(
    private readonly lookup: LookupFn = defaultLookup,
    private readonly request: RequestFn = httpsRequest as RequestFn,
  ) {}

  async fetchText(url: string, allowlist: readonly string[]): Promise<DocUrlResult> {
    const deadline = Date.now() + FETCH_TIMEOUT_MS;
    try {
      let current = url;
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const res = await this.hop(current, allowlist, deadline);
        if (res.kind === 'done') return { ok: true, text: res.text, finalUrl: res.finalUrl };
        current = res.next;
      }
      return { ok: false, reason: 'too_many_redirects' };
    } catch (e) {
      if (e instanceof Fail) return { ok: false, reason: e.reason };
      return { ok: false, reason: 'http_error' };
    }
  }

  private async hop(
    raw: string,
    allowlist: readonly string[],
    deadline: number,
  ): Promise<{ kind: 'done'; text: string; finalUrl: string } | { kind: 'redirect'; next: string }> {
    const v = validateUrl(raw);
    if (!v.ok) throw new Fail('not_https');
    const u = v.url;
    const host = u.hostname.toLowerCase();
    if (!isHostAllowed(host, allowlist)) throw new Fail('host_not_allowed');

    let addrs: { address: string; family: number }[];
    try {
      addrs = await this.withDeadline(this.lookup(host), deadline);
    } catch (e) {
      if (e instanceof Fail) throw e;
      throw new Fail('dns_failed');
    }
    if (addrs.length === 0) throw new Fail('dns_failed');
    if (!addrs.every((a) => isPublicAddress(a.address))) throw new Fail('private_address');
    const pinned = addrs[0]!;

    const res = await this.get(u, host, pinned, deadline);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400) {
      const loc = res.headers.location;
      discard(res);
      if (!loc) throw new Fail('http_error');
      let next: string;
      try {
        next = new URL(loc, u).toString();
      } catch {
        throw new Fail('http_error');
      }
      return { kind: 'redirect', next };
    }
    if (status < 200 || status >= 300) {
      discard(res);
      throw new Fail('http_error');
    }
    const type = String(res.headers['content-type'] ?? '')
      .split(';')[0]!
      .trim()
      .toLowerCase();
    if (!ALLOWED_TYPES.includes(type)) {
      discard(res);
      throw new Fail('bad_content_type');
    }
    const body = await this.readBody(res, deadline);
    return {
      kind: 'done',
      text: type === 'text/html' ? htmlToText(body) : body,
      finalUrl: `${u.origin}${u.pathname}`, // never carries query/fragment
    };
  }

  private get(
    u: URL,
    host: string,
    pinned: { address: string; family: number },
    deadline: number,
  ): Promise<IncomingMessage> {
    return new Promise((resolve, reject) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return reject(new Fail('timeout'));
      const req = this.request(
        {
          protocol: 'https:',
          host,
          port: 443,
          path: u.pathname + u.search,
          method: 'GET',
          agent: false, // fresh socket per hop: no pooled keep-alive reuse that could skip the pinned lookup
          servername: host,
          headers: { Host: host, Accept: 'text/markdown, text/plain, text/html', 'User-Agent': 'devdigest-intent/1' },
          // Pin the socket to the validated address; TLS still verifies `host`.
          lookup: ((_h: string, opts: { all?: boolean }, cb: (...a: unknown[]) => void) => {
            if (opts && opts.all) cb(null, [{ address: pinned.address, family: pinned.family }]);
            else cb(null, pinned.address, pinned.family);
          }) as RequestOptions['lookup'],
        },
        resolve,
      );
      const timer = setTimeout(() => {
        req.destroy();
        reject(new Fail('timeout'));
      }, remaining);
      req.on('error', (err) => {
        clearTimeout(timer);
        reject(err instanceof Fail ? err : new Fail('http_error'));
      });
      req.on('response', () => clearTimeout(timer));
      req.end();
    });
  }

  private readBody(res: IncomingMessage, deadline: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      const remaining = deadline - Date.now();
      const timer = setTimeout(() => {
        res.destroy();
        reject(new Fail('timeout'));
      }, Math.max(remaining, 0));
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY_BYTES) {
          clearTimeout(timer);
          res.destroy();
          reject(new Fail('too_large'));
          return;
        }
        chunks.push(c);
      });
      res.on('end', () => {
        clearTimeout(timer);
        resolve(Buffer.concat(chunks).toString('utf8'));
      });
      res.on('error', () => {
        clearTimeout(timer);
        reject(new Fail('http_error'));
      });
    });
  }

  private withDeadline<T>(p: Promise<T>, deadline: number): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Fail('timeout')), Math.max(deadline - Date.now(), 0));
      p.then(
        (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        (e) => {
          clearTimeout(timer);
          reject(e);
        },
      );
    });
  }
}
