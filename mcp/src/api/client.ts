import type { z } from 'zod/v4';
import { log } from '../log.js';
import {
  AgentList,
  ApiErrorBody,
  CancelRunResponse,
  ConventionList,
  PullRef,
  RepoList,
  ReviewRecordList,
  ReviewRunResponse,
  RunSummaryList,
} from './schemas.js';

/** The API could not be reached: connection refused, network failure or per-request timeout. */
export class ApiUnreachableError extends Error {
  readonly baseUrl: string;
  readonly reason: 'network' | 'timeout';

  constructor(baseUrl: string, reason: 'network' | 'timeout', cause?: unknown) {
    super(`DevDigest API is not reachable at ${baseUrl} (${reason})`, { cause });
    this.name = 'ApiUnreachableError';
    this.baseUrl = baseUrl;
    this.reason = reason;
  }
}

/** The API answered with a non-2xx status, or with a 2xx body that does not match the expected shape. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export const UNEXPECTED_RESPONSE = 'UNEXPECTED_RESPONSE';

export interface DevDigestApiOptions {
  /** Loopback base URL from config, without a trailing slash. */
  baseUrl: string;
  fetch: typeof globalThis.fetch;
  timeoutMs: number;
}

export interface RequestOptions {
  /** Extra caller signal (e.g. MCP request cancellation); combined with the per-request timeout. */
  signal?: AbortSignal;
}

type Method = 'GET' | 'POST';

/** HTTP client for the DevDigest API. Every response is parsed once here, at the edge. */
export class DevDigestApi {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof globalThis.fetch;
  private readonly timeoutMs: number;

  constructor({ baseUrl, fetch, timeoutMs }: DevDigestApiOptions) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetchFn = fetch;
    this.timeoutMs = timeoutMs;
  }

  listRepos(opts?: RequestOptions) {
    return this.request('GET', '/repos', RepoList, undefined, opts);
  }

  pullByNumber(repoId: string, number: number, opts?: RequestOptions) {
    return this.request('GET', `/repos/${seg(repoId)}/pulls/by-number/${seg(String(number))}`, PullRef, undefined, opts);
  }

  listAgents(opts?: RequestOptions) {
    return this.request('GET', '/agents', AgentList, undefined, opts);
  }

  startReview(prId: string, agentId: string, opts?: RequestOptions) {
    return this.request('POST', `/pulls/${seg(prId)}/review`, ReviewRunResponse, { agentId }, opts);
  }

  listRuns(prId: string, opts?: RequestOptions) {
    return this.request('GET', `/pulls/${seg(prId)}/runs`, RunSummaryList, undefined, opts);
  }

  cancelRun(runId: string, opts?: RequestOptions) {
    return this.request('POST', `/runs/${seg(runId)}/cancel`, CancelRunResponse, undefined, opts);
  }

  listReviews(prId: string, query: { latest?: 'per-agent' } = {}, opts?: RequestOptions) {
    const qs = query.latest ? `?latest=${encodeURIComponent(query.latest)}` : '';
    return this.request('GET', `/pulls/${seg(prId)}/reviews${qs}`, ReviewRecordList, undefined, opts);
  }

  listConventions(repoId: string, opts?: RequestOptions) {
    return this.request('GET', `/repos/${seg(repoId)}/conventions`, ConventionList, undefined, opts);
  }

  private async request<S extends z.ZodType>(
    method: Method,
    path: string,
    schema: S,
    body: unknown,
    opts: RequestOptions = {},
  ): Promise<z.output<S>> {
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
    // No Origin header: the API treats requests with an Origin as browser traffic.
    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';

    let res: Response;
    let text: string;
    try {
      res = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers,
        signal,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      text = await res.text();
    } catch (err) {
      // A caller abort is a cancellation, not an outage: let the caller see its own abort reason.
      if (opts.signal?.aborted) throw opts.signal.reason ?? err;
      throw new ApiUnreachableError(this.baseUrl, timeout.aborted ? 'timeout' : 'network', err);
    }

    if (!res.ok) throw toApiError(res, text);

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      log.warn(`${method} ${path}: response is not JSON`);
      throw new ApiError(res.status, UNEXPECTED_RESPONSE, 'unexpected API response');
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      // Issue paths only; the raw body is never logged or returned.
      const paths = parsed.error.issues.map((i) => i.path.join('.') || '(root)').slice(0, 5);
      log.warn(`${method} ${path}: response does not match the expected shape`, paths);
      throw new ApiError(res.status, UNEXPECTED_RESPONSE, 'unexpected API response');
    }
    return parsed.data;
  }
}

function seg(value: string): string {
  return encodeURIComponent(value);
}

function toApiError(res: Response, text: string): ApiError {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  const body = ApiErrorBody.safeParse(json);
  if (body.success) return new ApiError(res.status, body.data.error.code, body.data.error.message);
  return new ApiError(res.status, `HTTP_${res.status}`, res.statusText || `request failed with status ${res.status}`);
}
