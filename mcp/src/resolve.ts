// Identifier translation: 'owner/name' → repo id, PR number → PR id, agent name or id → agent. Identity matches
// against API data only; caches hold immutable lookups (repos and agents for a TTL, PR ids until a 404).
import { ApiError, ApiUnreachableError, type DevDigestApi } from './api/client.js';
import { REPO_FULL_NAME_RE, type Agent, type PullRef, type Repo } from './api/schemas.js';
import { ToolError } from './errors.js';
import { CAPS, truncateText } from './format.js';

export const LOOKUP_TTL_MS = 60_000;
export const KNOWN_REPOS_SHOWN = 20;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Words API failures for the model (E1, E429, E5xx). Returns a ToolError for API errors and leaves anything else
 * (a ToolError, a caller abort, a bug) as it is, so callers can `throw mapApiError(err)`.
 */
export function mapApiError(err: unknown): unknown {
  if (err instanceof ToolError) return err;
  if (err instanceof ApiUnreachableError) {
    return new ToolError(
      `DevDigest API is not reachable at ${err.baseUrl}.`,
      'Start it from the repo root with ./scripts/dev.sh, then retry.',
    );
  }
  if (err instanceof ApiError) {
    if (err.status === 429) {
      return new ToolError(
        'Rate limited by the DevDigest API.',
        'Wait about 60 s before retrying; do not retry in a loop.',
      );
    }
    return new ToolError(
      `DevDigest API error ${err.code}: ${truncateText(err.message.trim().replace(/\.+$/, ''), CAPS.errorMessage)}.`,
      'Retry once; if it repeats, check the API terminal.',
    );
  }
  return err;
}

/** E4: the PR is not imported (B3 lookup or a PR-scoped endpoint answered 404). */
export function prNotImportedError(number: number, repoFullName: string): ToolError {
  return new ToolError(
    `PR #${number} is not imported for ${repoFullName}.`,
    "Open the repo's Pull Requests page in the web UI (it imports open PRs when a GitHub token is set in Settings), then retry.",
  );
}

export type ResolverApi = Pick<DevDigestApi, 'listRepos' | 'pullByNumber' | 'listAgents'>;

export interface ResolverDeps {
  api: ResolverApi;
  /** Milliseconds clock for cache TTLs (injected in tests). */
  now?: () => number;
  ttlMs?: number;
}

interface Cached<T> {
  value: T;
  at: number;
}

export class Resolver {
  private readonly api: ResolverApi;
  private readonly now: () => number;
  private readonly ttlMs: number;
  private repos: Cached<Repo[]> | undefined;
  private agents: Cached<Agent[]> | undefined;
  private readonly pulls = new Map<string, PullRef>();

  constructor({ api, now = Date.now, ttlMs = LOOKUP_TTL_MS }: ResolverDeps) {
    this.api = api;
    this.now = now;
    this.ttlMs = ttlMs;
  }

  /** 'owner/name' → repo. E2 on a bad format, E3 when the repo is not added to DevDigest. */
  async resolveRepo(fullName: string): Promise<Repo> {
    const wanted = fullName.trim();
    if (!REPO_FULL_NAME_RE.test(wanted)) {
      throw new ToolError("repo must be 'owner/name', e.g. 'acme/web'.", 'Retry with repo in that format.');
    }
    const find = (repos: Repo[]) =>
      repos.find((r) => r.full_name === wanted) ??
      unique(repos.filter((r) => r.full_name.toLowerCase() === wanted.toLowerCase()));

    let { value: repos, fresh } = await this.cachedRepos();
    let repo = find(repos);
    if (!repo && !fresh) {
      // A cached miss may be a repo added since the last fetch: look once more before failing.
      ({ value: repos } = await this.cachedRepos(true));
      repo = find(repos);
    }
    if (repo) return repo;

    const names = repos.map((r) => r.full_name);
    const shown = names.slice(0, KNOWN_REPOS_SHOWN).join(', ') || '(none)';
    const more = names.length > KNOWN_REPOS_SHOWN ? ` (+${names.length - KNOWN_REPOS_SHOWN} more)` : '';
    throw new ToolError(
      `Repo '${wanted}' is not added to DevDigest. Known repos: ${shown}${more}.`,
      'Add it in the web UI (Add repository).',
    );
  }

  /** PR number → imported PR (B3 endpoint, no GitHub sync). E4 when the PR is not imported. */
  async resolvePr(repoId: string, repoFullName: string, number: number): Promise<PullRef> {
    const key = pullKey(repoId, number);
    const cached = this.pulls.get(key);
    if (cached) return cached;
    try {
      const pull = await this.api.pullByNumber(repoId, number);
      this.pulls.set(key, pull);
      return pull;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        this.pulls.delete(key);
        throw prNotImportedError(number, repoFullName);
      }
      throw mapApiError(err);
    }
  }

  /** Drops a cached PR id, e.g. after another endpoint answered 404 for it. */
  forgetPr(repoId: string, number: number): void {
    this.pulls.delete(pullKey(repoId, number));
  }

  /** Agent uuid, or exact name (case-insensitive when no exact-case match). E5 when none, E6 when ambiguous. */
  async resolveAgent(nameOrId: string): Promise<Agent> {
    const wanted = nameOrId.trim();
    const find = (agents: Agent[]): Agent | Agent[] | undefined => {
      if (UUID_RE.test(wanted)) {
        const byId = agents.find((a) => a.id.toLowerCase() === wanted.toLowerCase());
        if (byId) return byId;
      }
      const exact = agents.filter((a) => a.name === wanted);
      if (exact.length === 1) return exact[0];
      const matches = exact.length > 1 ? exact : agents.filter((a) => a.name.toLowerCase() === wanted.toLowerCase());
      if (matches.length === 1) return matches[0];
      return matches.length > 1 ? matches : undefined;
    };

    const { value, fresh } = await this.cachedAgents();
    let found = find(value);
    if (found === undefined && !fresh) found = find((await this.cachedAgents(true)).value);

    if (found === undefined) {
      throw new ToolError(`Agent '${wanted}' not found.`, 'Call list_agents for valid names or ids.');
    }
    if (Array.isArray(found)) {
      throw new ToolError(
        `Several agents are named '${wanted}': ${found.map((a) => a.id).join(', ')}.`,
        'Pass one of these ids as agent.',
      );
    }
    return found;
  }

  private async cachedRepos(force = false): Promise<{ value: Repo[]; fresh: boolean }> {
    if (!force && this.repos && this.isFresh(this.repos)) return { value: this.repos.value, fresh: false };
    const value = await this.call(() => this.api.listRepos());
    this.repos = { value, at: this.now() };
    return { value, fresh: true };
  }

  private async cachedAgents(force = false): Promise<{ value: Agent[]; fresh: boolean }> {
    if (!force && this.agents && this.isFresh(this.agents)) return { value: this.agents.value, fresh: false };
    const value = await this.call(() => this.api.listAgents());
    this.agents = { value, at: this.now() };
    return { value, fresh: true };
  }

  private isFresh(entry: Cached<unknown>): boolean {
    return this.now() - entry.at < this.ttlMs;
  }

  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      throw mapApiError(err);
    }
  }
}

function pullKey(repoId: string, number: number): string {
  return `${repoId}#${number}`;
}

function unique<T>(items: T[]): T | undefined {
  return items.length === 1 ? items[0] : undefined;
}
