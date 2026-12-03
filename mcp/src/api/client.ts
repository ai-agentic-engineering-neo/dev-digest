import { z } from 'zod';
import {
  Agent,
  BlastRadiusResponse,
  PrDetail,
  PrMeta,
  Repo,
  RepoConventions,
  ReviewRunResponse,
  RunResult,
  Skill,
} from '@devdigest/shared';
import { API_TIMEOUT_MS } from '../constants.js';

const ERROR_MESSAGE_MAX = 300;

/** fetch failed (connection refused / DNS) or the request timed out. */
export class ApiUnreachableError extends Error {
  constructor(readonly baseUrl: string) {
    super(`DevDigest API is not reachable at ${baseUrl}`);
    this.name = 'ApiUnreachableError';
  }
}

/** The API answered with a non-2xx status (parsed `{error:{code,message}}` envelope). */
export class ApiHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiHttpError';
  }
}

/** The API answered 2xx but the body does not match the shared contract. */
export class ApiShapeError extends Error {
  constructor(readonly path: string) {
    super(`Unexpected response shape from ${path}`);
    this.name = 'ApiShapeError';
  }
}

const AgentListItem = Agent.pick({
  id: true,
  name: true,
  description: true,
  provider: true,
  model: true,
  enabled: true,
});
const PullDetailItem = PrDetail.pick({ number: true });
const RepoListItem = Repo.pick({ id: true, owner: true, name: true, full_name: true });
const PullListItem = PrMeta.pick({ id: true, number: true, title: true });
const SkillListItem = Skill.pick({
  id: true,
  name: true,
  description: true,
  type: true,
  body: true,
  enabled: true,
});

export type AgentListItem = z.infer<typeof AgentListItem>;
export type RepoListItem = z.infer<typeof RepoListItem>;
export type PullListItem = z.infer<typeof PullListItem>;
export type SkillListItem = z.infer<typeof SkillListItem>;

export interface DevDigestApiOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

/** Thin HTTP client of the DevDigest API: every response is parsed with a shared contract. */
export class DevDigestApi {
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: DevDigestApiOptions) {
    this.baseUrl = opts.baseUrl;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  listAgents(signal?: AbortSignal): Promise<AgentListItem[]> {
    return this.request('GET', '/agents', z.array(AgentListItem), { signal });
  }

  listRepos(signal?: AbortSignal): Promise<RepoListItem[]> {
    return this.request('GET', '/repos', z.array(RepoListItem), { signal });
  }

  listPulls(repoId: string, signal?: AbortSignal): Promise<PullListItem[]> {
    return this.request('GET', `/repos/${encodeURIComponent(repoId)}/pulls`, z.array(PullListItem), { signal });
  }

  startReview(prId: string, agentId: string, signal?: AbortSignal): Promise<ReviewRunResponse> {
    return this.request('POST', `/pulls/${encodeURIComponent(prId)}/review`, ReviewRunResponse, {
      body: { agentId },
      signal,
    });
  }

  getRun(runId: string, signal?: AbortSignal): Promise<RunResult> {
    return this.request('GET', `/runs/${encodeURIComponent(runId)}`, RunResult, { signal });
  }

  getConventions(repoId: string, signal?: AbortSignal): Promise<RepoConventions> {
    return this.request('GET', `/repos/${encodeURIComponent(repoId)}/conventions`, RepoConventions, { signal });
  }

  /** GET /pulls/:id — makes the server persist the PR's files (best-effort refresh). */
  refreshPull(prId: string, signal?: AbortSignal): Promise<{ number: number }> {
    return this.request('GET', `/pulls/${encodeURIComponent(prId)}`, PullDetailItem, { signal });
  }

  getBlast(prId: string, signal?: AbortSignal): Promise<BlastRadiusResponse> {
    return this.request('GET', `/pulls/${encodeURIComponent(prId)}/blast`, BlastRadiusResponse, { signal });
  }

  listSkills(signal?: AbortSignal): Promise<SkillListItem[]> {
    return this.request('GET', '/skills', z.array(SkillListItem), { signal });
  }

  private async request<S extends z.ZodTypeAny>(
    method: 'GET' | 'POST',
    path: string,
    schema: S,
    opts: { body?: unknown; signal?: AbortSignal | undefined } = {},
  ): Promise<z.infer<S>> {
    const timeout = AbortSignal.timeout(API_TIMEOUT_MS);
    const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
    const headers: Record<string, string> = { accept: 'application/json' };
    if (opts.body !== undefined) headers['content-type'] = 'application/json';

    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
        signal,
      });
    } catch (err) {
      // Caller-initiated abort propagates as is; everything else means "API down / too slow".
      if (opts.signal?.aborted) throw err;
      throw new ApiUnreachableError(this.baseUrl);
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch {
      json = undefined;
    }

    if (!res.ok) {
      const env = z
        .object({ error: z.object({ code: z.string(), message: z.string() }) })
        .safeParse(json);
      const code = env.success ? env.data.error.code : `http_${res.status}`;
      const message = env.success ? env.data.error.message : res.statusText || 'request failed';
      throw new ApiHttpError(res.status, code, message.slice(0, ERROR_MESSAGE_MAX));
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ApiShapeError(path);
    return parsed.data;
  }
}
