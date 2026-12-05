/**
 * Domain ring of the reviews module: pure rules about which reviews count.
 * No I/O, no framework imports.
 */

/** What `latestPerAgent` needs to know about an item. `createdAt` is epoch milliseconds. */
export interface LatestPerAgentKey {
  id: string;
  agentId: string | null;
  createdAt: number;
}

/**
 * Rule L (D4): the latest item of each agent, newest first. An item without an
 * agent counts on its own. Ties on `createdAt` resolve by `id` descending, so
 * the result does not depend on input order. Items with a repeated `id` are
 * treated as one (the first occurrence wins).
 */
export function latestPerAgent<T>(items: readonly T[], key: (t: T) => LatestPerAgentKey): T[] {
  const byId = new Map<string, { item: T; agentKey: string; createdAt: number }>();
  for (const item of items) {
    const k = key(item);
    if (!byId.has(k.id)) {
      byId.set(k.id, { item, agentKey: k.agentId ?? `review:${k.id}`, createdAt: k.createdAt });
    }
  }

  const newestFirst = [...byId.entries()].sort(
    ([idA, a], [idB, b]) => b.createdAt - a.createdAt || (idA < idB ? 1 : idA > idB ? -1 : 0),
  );
  const seenAgents = new Set<string>();
  const out: T[] = [];
  for (const [, { item, agentKey }] of newestFirst) {
    if (seenAgents.has(agentKey)) continue;
    seenAgents.add(agentKey);
    out.push(item);
  }
  return out;
}
