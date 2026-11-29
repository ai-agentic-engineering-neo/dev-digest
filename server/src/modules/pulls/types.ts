/**
 * pulls — domain types. Plain data the service and helpers work with; the
 * repository maps DB rows into these so no Drizzle type leaves infrastructure
 * (onion rule OA-D2).
 */

/** The bits of a repo the PR use cases need to address GitHub. */
export interface RepoCoords {
  id: string;
  owner: string;
  name: string;
}

/** A persisted pull request (camelCase domain view of `pull_requests`). */
export interface PullRecord {
  id: string;
  repoId: string;
  number: number;
  title: string;
  author: string;
  branch: string;
  base: string;
  headSha: string;
  lastReviewedSha: string | null;
  additions: number;
  deletions: number;
  filesCount: number;
  /** GitHub merge state (open/merged/closed), not the derived review status. */
  status: string;
  body: string | null;
  openedAt: Date | null;
  updatedAt: Date | null;
}

export interface DiffStats {
  additions: number;
  deletions: number;
  filesCount: number;
}

/** Logging port: the service warns on degraded (offline) paths. */
export interface PullsLogger {
  warn: (obj: unknown, msg?: string) => void;
}
