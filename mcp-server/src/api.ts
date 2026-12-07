import { z, type ZodType, type ZodTypeDef } from 'zod';
import { HTTP_TIMEOUT_MS } from './config.js';
import {
  AgentSchema,
  BlastSchema,
  ConventionListSchema,
  PrMetaSchema,
  RepoSchema,
  ReviewSchema,
  RunSummarySchema,
  StartReviewSchema,
  type ApiAgent,
  type ApiBlast,
  type ApiConventionList,
  type ApiPrMeta,
  type ApiRepo,
  type ApiReview,
  type ApiRunSummary,
} from './api-schemas.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** The API answered with an error status (usually `{error:{code,message}}`). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The API could not be reached (connection refused, DNS, timeout). */
export class ApiUnavailableError extends Error {
  constructor(
    readonly baseUrl: string,
    cause?: unknown,
  ) {
    super(`DevDigest API is not reachable at ${baseUrl}`, { cause });
    this.name = 'ApiUnavailableError';
  }
}

export interface DevDigestApiOptions {
  baseUrl: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

/** Thin typed HTTP client. No business rules: it only fetches and validates shapes. */
export class DevDigestApi {
  readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;

  constructor(opts: DevDigestApiOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
    this.timeoutMs = opts.timeoutMs ?? HTTP_TIMEOUT_MS;
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    schema: ZodType<T, ZodTypeDef, unknown>,
    body?: unknown,
  ): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers: {
          accept: 'application/json',
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new ApiUnavailableError(this.baseUrl, err);
    }

    const text = await res.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }

    if (!res.ok) {
      const env = json as { error?: { code?: unknown; message?: unknown } } | undefined;
      const code = typeof env?.error?.code === 'string' ? env.error.code : `http_${res.status}`;
      const message =
        typeof env?.error?.message === 'string' ? env.error.message : res.statusText || 'Request failed';
      throw new ApiError(res.status, code, message);
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new ApiError(
        res.status,
        'unexpected_response',
        `${method} ${path} returned an unexpected shape (${parsed.error.issues[0]?.message ?? 'invalid'})`,
      );
    }
    return parsed.data;
  }

  listAgents(): Promise<ApiAgent[]> {
    return this.request('GET', '/agents', z.array(AgentSchema));
  }

  listRepos(): Promise<ApiRepo[]> {
    return this.request('GET', '/repos', z.array(RepoSchema));
  }

  /** Note: the API syncs the PR list with GitHub on this GET. */
  listPulls(repoId: string): Promise<ApiPrMeta[]> {
    return this.request('GET', `/repos/${repoId}/pulls`, z.array(PrMetaSchema));
  }

  /** Opening a PR fills its files and diff on the server side. */
  async getPull(prId: string): Promise<void> {
    await this.request('GET', `/pulls/${prId}`, z.unknown());
  }

  /** Blast radius of a PR; the API reads the PR's stored files, so call `getPull` first. */
  getBlast(prId: string): Promise<ApiBlast> {
    return this.request('GET', `/pulls/${prId}/blast`, BlastSchema);
  }

  async startReview(prId: string, agentId: string): Promise<string> {
    const out = await this.request('POST', `/pulls/${prId}/review`, StartReviewSchema, { agentId });
    const run = out.runs[0];
    if (!run) throw new ApiError(200, 'no_run', 'The API started no run');
    return run.run_id;
  }

  listRuns(prId: string): Promise<ApiRunSummary[]> {
    return this.request('GET', `/pulls/${prId}/runs`, z.array(RunSummarySchema));
  }

  listReviews(prId: string): Promise<ApiReview[]> {
    return this.request('GET', `/pulls/${prId}/reviews`, z.array(ReviewSchema));
  }

  listConventions(repoId: string): Promise<ApiConventionList> {
    return this.request('GET', `/repos/${repoId}/conventions`, ConventionListSchema);
  }
}
