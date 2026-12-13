import {
  Agent,
  ApiErrorBody,
  BlastRadius,
  ConventionList,
  PrMeta,
  Repo,
  ReviewRecord,
  ReviewRunResponse,
  RunSummary,
} from '@devdigest/shared';
import type { ZodType, ZodTypeDef } from 'zod';
import { apiError, apiTimeout, apiUnreachable, badResponse, rateLimited, ToolError } from './errors';

/** The local DevDigest API, one method per route the tools use. Every response is parsed with its shared contract. */
export interface ApiClient {
  listAgents(): Promise<Agent[]>;
  listRepos(): Promise<Repo[]>;
  listPulls(repoId: string): Promise<PrMeta[]>;
  startReview(prId: string, agentId: string): Promise<ReviewRunResponse>;
  listRuns(prId: string): Promise<RunSummary[]>;
  listReviews(prId: string): Promise<ReviewRecord[]>;
  listConventions(repoId: string): Promise<ConventionList>;
  getBlastRadius(prId: string): Promise<BlastRadius>;
}

export interface ApiClientOptions {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
  requestTimeoutMs: number;
}

// Contract schemas may come from the server's zod instance at runtime, so only
// their own methods (`.safeParse`, `.array()`) are used here.
type Schema<T> = ZodType<T, ZodTypeDef, unknown>;

export function createApiClient({ baseUrl, fetch = globalThis.fetch, requestTimeoutMs }: ApiClientOptions): ApiClient {
  const id = (value: string) => encodeURIComponent(value);

  async function call<T>(method: 'GET' | 'POST', path: string, schema: Schema<T>, body?: unknown): Promise<T> {
    const route = `${method} ${path}`;
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method,
        headers:
          body === undefined
            ? { accept: 'application/json' }
            : { accept: 'application/json', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
    } catch (err) {
      throw networkError(err, baseUrl, requestTimeoutMs);
    }

    const json: unknown = await res.json().catch(() => undefined);
    if (!res.ok) {
      if (res.status === 429) throw rateLimited();
      const parsed = ApiErrorBody.safeParse(json);
      if (parsed.success) throw apiError(res.status, parsed.data.error.code, parsed.data.error.message);
      throw apiError(res.status, 'http_error', res.statusText || 'request failed');
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw badResponse(route);
    return parsed.data;
  }

  return {
    listAgents: () => call('GET', '/agents', Agent.array()),
    listRepos: () => call('GET', '/repos', Repo.array()),
    listPulls: (repoId) => call('GET', `/repos/${id(repoId)}/pulls`, PrMeta.array()),
    startReview: (prId, agentId) => call('POST', `/pulls/${id(prId)}/review`, ReviewRunResponse, { agentId }),
    listRuns: (prId) => call('GET', `/pulls/${id(prId)}/runs`, RunSummary.array()),
    listReviews: (prId) => call('GET', `/pulls/${id(prId)}/reviews`, ReviewRecord.array()),
    listConventions: (repoId) => call('GET', `/repos/${id(repoId)}/conventions`, ConventionList),
    getBlastRadius: (prId) => call('GET', `/pulls/${id(prId)}/blast`, BlastRadius),
  };
}

function networkError(err: unknown, baseUrl: string, timeoutMs: number): ToolError {
  const name = err instanceof Error ? err.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return apiTimeout(baseUrl, Math.round(timeoutMs / 1000));
  // A rejected fetch (ECONNREFUSED, ENOTFOUND, ECONNRESET, …) means the API is not there.
  return apiUnreachable(baseUrl);
}
