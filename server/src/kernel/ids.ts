/**
 * Branded ids shared across modules. Purely compile-time: at runtime they are
 * plain strings. Brand a raw string only at a trust boundary (parsed request,
 * DB row mapper), never deep inside domain logic.
 */
declare const brand: unique symbol;

export type Brand<T, B extends string> = T & { readonly [brand]: B };

export type WorkspaceId = Brand<string, 'WorkspaceId'>;
export type UserId = Brand<string, 'UserId'>;
export type RepoId = Brand<string, 'RepoId'>;
export type PullRequestId = Brand<string, 'PullRequestId'>;
export type AgentId = Brand<string, 'AgentId'>;
export type RunId = Brand<string, 'RunId'>;
export type ReviewId = Brand<string, 'ReviewId'>;
export type FindingId = Brand<string, 'FindingId'>;
