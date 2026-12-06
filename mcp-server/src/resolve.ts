import type { DevDigestApi } from './api.js';
import type { ApiAgent, ApiRepo } from './api-schemas.js';
import { KNOWN_PRS_MAX } from './config.js';
import { ToolError } from './errors.js';

export interface ResolvedPull {
  repo: ApiRepo;
  prId: string;
  number: number;
}

/**
 * Translates owner/name, PR number and agent name into API ids by reading the API's
 * lists (the same way the web client does). Hits are cached for the process lifetime;
 * misses are never cached, so a repo imported later is found on the next call.
 */
export class Resolver {
  private readonly repoCache = new Map<string, ApiRepo>();
  private readonly pullCache = new Map<string, string>();

  constructor(private readonly api: DevDigestApi) {}

  async repo(fullName: string): Promise<ApiRepo> {
    const key = fullName.toLowerCase();
    const cached = this.repoCache.get(key);
    if (cached) return cached;

    const repos = await this.api.listRepos();
    const found = repos.find((r) => r.full_name.toLowerCase() === key);
    if (!found) {
      const imported = repos.map((r) => r.full_name).join(', ') || 'none';
      throw new ToolError(
        `Repository '${fullName}' is not imported in DevDigest. Imported: ${imported}. Use one of these, or add the repo in DevDigest (Add repo).`,
      );
    }
    this.repoCache.set(key, found);
    return found;
  }

  async pull(fullName: string, number: number): Promise<ResolvedPull> {
    const repo = await this.repo(fullName);
    const key = `${repo.id}#${number}`;
    const cached = this.pullCache.get(key);
    if (cached) return { repo, prId: cached, number };

    const pulls = await this.api.listPulls(repo.id);
    const found = pulls.find((p) => p.number === number);
    if (!found || !found.id) {
      const known =
        pulls
          .map((p) => p.number)
          .sort((a, b) => b - a)
          .slice(0, KNOWN_PRS_MAX)
          .map((n) => `#${n}`)
          .join(', ') || 'none';
      throw new ToolError(
        `PR #${number} is not in DevDigest for ${repo.full_name}. Known PRs: ${known}. Check the number with gh pr list or the GitHub MCP; DevDigest lists open and recently closed PRs.`,
      );
    }
    this.pullCache.set(key, found.id);
    return { repo, prId: found.id, number };
  }

  /** Exact id first, then a case-insensitive name; an ambiguous name is an error. */
  async agent(nameOrId: string): Promise<ApiAgent> {
    const agents = await this.api.listAgents();
    const byId = agents.find((a) => a.id === nameOrId);
    if (byId) return byId;

    const wanted = nameOrId.trim().toLowerCase();
    const byName = agents.filter((a) => a.name.toLowerCase() === wanted);
    if (byName.length === 1 && byName[0]) return byName[0];

    const names = agents.map((a) => a.name).join(', ') || 'none';
    if (byName.length > 1) {
      throw new ToolError(
        `Agent name '${nameOrId}' is ambiguous: ${byName.length} agents have it. Pass the agent id instead. Available: ${agents.map((a) => `${a.name} (${a.id})`).join(', ')}.`,
      );
    }
    throw new ToolError(
      `Agent '${nameOrId}' not found. Available: ${names}. Call list_agents for ids.`,
    );
  }
}
