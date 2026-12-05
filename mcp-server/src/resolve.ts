import type { Agent, PrMeta, Repo } from '@devdigest/shared';
import type { ApiClient } from './api-client';
import { ambiguousAgent, disabledAgent, prNotStored, unknownAgent, unknownPr, unknownRepo } from './errors';

/** A PR whose row is stored in DevDigest (has an id usable in API paths). */
export type StoredPr = PrMeta & { id: string };

/** `owner/name` (case-insensitive) → the imported repo. */
export async function resolveRepo(api: ApiClient, input: string): Promise<Repo> {
  const repos = await api.listRepos();
  const wanted = input.trim().toLowerCase();
  const found = repos.find((r) => r.full_name.toLowerCase() === wanted);
  if (!found) throw unknownRepo(input, repos.map((r) => r.full_name));
  return found;
}

/** PR number → the stored PR of that repo. */
export async function resolvePr(api: ApiClient, repo: Repo, number: number): Promise<StoredPr> {
  const pulls = await api.listPulls(repo.id);
  const found = pulls.find((p) => p.number === number);
  if (!found) {
    const known = [...pulls].sort((a, b) => a.number - b.number);
    throw unknownPr(number, repo.full_name, known);
  }
  if (!found.id) throw prNotStored(number, repo.full_name);
  return { ...found, id: found.id };
}

/**
 * Agent id (exact) or name (case-insensitive, trimmed) → the agent.
 * `requireEnabled` refuses a disabled agent: the API does not check it for a
 * single agentId, so the MCP does.
 */
export async function resolveAgent(
  api: ApiClient,
  input: string,
  { requireEnabled }: { requireEnabled: boolean },
): Promise<Agent> {
  const agents = await api.listAgents();
  const byId = agents.find((a) => a.id === input);
  const wanted = input.trim().toLowerCase();
  const byName = agents.filter((a) => a.name.trim().toLowerCase() === wanted);
  if (!byId && byName.length > 1) throw ambiguousAgent(input, byName.map((a) => a.id));
  const found = byId ?? byName[0];
  if (!found) throw unknownAgent(input, agents.map((a) => a.name));
  if (requireEnabled && !found.enabled) throw disabledAgent(found.name);
  return found;
}
