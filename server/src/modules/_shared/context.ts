import type { FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import { LRUCache } from 'lru-cache';
import type { Container } from '../../platform/container.js';
import * as t from '../../db/schema.js';

export interface RequestContext {
  workspaceId: string;
  userId: string;
}

/** Header a client sends to pick a workspace by slug (multi-workspace mode). */
export const WORKSPACE_HEADER = 'x-devdigest-workspace';

/** slug → workspace id; slugs rarely change, so a short TTL is enough. */
const slugCache = new LRUCache<string, string>({ max: 500, ttl: 5 * 60_000 });

/** Reads the requested workspace slug, or null when the header is absent or malformed. */
export function readWorkspaceSlug(req: Pick<FastifyRequest, 'headers'>): string | null {
  const raw = req.headers[WORKSPACE_HEADER];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return null;
  const slug = value.trim().toLowerCase();
  return /^[a-z0-9-]{1,64}$/.test(slug) ? slug : null;
}

async function workspaceIdBySlug(container: Container, slug: string): Promise<string | null> {
  const cached = slugCache.get(slug);
  if (cached) return cached;
  const [row] = await container.db
    .select({ id: t.workspaces.id })
    .from(t.workspaces)
    .where(eq(t.workspaces.slug, slug));
  if (!row) return null;
  slugCache.set(slug, row.id);
  return row.id;
}

/**
 * Resolve the tenancy context for a request via the AuthProvider. In MVP
 * (LocalNoAuthProvider) this returns the default workspace + system user; with
 * DEVDIGEST_WORKSPACE_HEADER=true a client may switch workspace per request.
 * Every module uses this so workspace scoping is never forgotten.
 */
export async function getContext(
  container: Container,
  req: FastifyRequest,
): Promise<RequestContext> {
  const [user, workspace] = await Promise.all([
    container.auth.currentUser(req),
    container.auth.currentWorkspace(req),
  ]);
  const slug = container.config.workspaceHeader ? readWorkspaceSlug(req) : null;
  const requested = slug ? await workspaceIdBySlug(container, slug) : null;
  return { workspaceId: requested ?? workspace.id, userId: user.id };
}
