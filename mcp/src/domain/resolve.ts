/** Pure name → id resolution over API lists (no I/O). */

export function parseRepoSlug(s: string): { owner: string; name: string } | null {
  const m = /^([\w.-]+)\/([\w.-]+)$/.exec(s.trim());
  return m ? { owner: m[1]!, name: m[2]! } : null;
}

export type AgentMatch<A> =
  | { ok: true; agent: A }
  | { ok: false; reason: 'not_found'; candidates: A[] }
  | { ok: false; reason: 'ambiguous'; candidates: A[] };

/** Exact id first, then case-insensitive name; several name matches are ambiguous. */
export function matchAgent<A extends { id: string; name: string }>(agents: A[], query: string): AgentMatch<A> {
  const q = query.trim();
  const byId = agents.find((a) => a.id === q);
  if (byId) return { ok: true, agent: byId };
  const lower = q.toLowerCase();
  const byName = agents.filter((a) => a.name.toLowerCase() === lower);
  if (byName.length === 1) return { ok: true, agent: byName[0]! };
  if (byName.length > 1) return { ok: false, reason: 'ambiguous', candidates: byName };
  return { ok: false, reason: 'not_found', candidates: agents };
}

/** Repo by `owner/name` (case-insensitive). */
export function findRepo<R extends { full_name: string }>(repos: R[], slug: string): R | undefined {
  const lower = slug.trim().toLowerCase();
  return repos.find((r) => r.full_name.toLowerCase() === lower);
}

/** PR by number; the record must carry a non-empty id. */
export function findPull<P extends { number: number; id?: string | null | undefined }>(
  pulls: P[],
  number: number,
): (P & { id: string }) | undefined {
  const p = pulls.find((x) => x.number === number);
  return p && p.id ? (p as P & { id: string }) : undefined;
}
