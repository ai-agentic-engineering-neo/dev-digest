import type { ConventionCandidate, ConventionDraft } from '@devdigest/shared';

/**
 * Ports of the conventions use cases. `ConventionsRepository` (Drizzle)
 * implements `ConventionStore`; the facade (index.ts) adapts git, repo-intel and
 * the LLM provider to the other three.
 */

export interface ConventionRepo {
  id: string;
  owner: string;
  name: string;
  /** Null until the repo has been cloned. */
  clonePath: string | null;
}

export interface ConventionPatch {
  rule?: string;
  accepted?: boolean;
}

export interface ConventionStore {
  findRepo(workspaceId: string, repoId: string): Promise<ConventionRepo | undefined>;
  /** Candidates of one repo, strongest first. */
  listByRepo(workspaceId: string, repoId: string): Promise<ConventionCandidate[]>;
  /** Replace ALL of the repo's candidates with `drafts` (one transaction). */
  replaceForRepo(
    workspaceId: string,
    repoId: string,
    drafts: ConventionDraft[],
  ): Promise<ConventionCandidate[]>;
  update(
    workspaceId: string,
    id: string,
    patch: ConventionPatch,
  ): Promise<ConventionCandidate | undefined>;
  setAcceptedForRepo(workspaceId: string, repoId: string, accepted: boolean): Promise<void>;
  /** Discard one candidate. False when no such candidate in the workspace. */
  delete(workspaceId: string, id: string): Promise<boolean>;
}

/** Reads a file of a cloned repo; null when it is missing or unreadable. */
export interface RepoFiles {
  read(repo: { owner: string; name: string }, path: string): Promise<string | null>;
}

/** Ranked source files of the repo (repo-intel); [] when not indexed. */
export interface SampleSource {
  getConventionSamples(repoId: string, n: number): Promise<string[]>;
}

export interface ExtractionRequest {
  repoName: string;
  /** The user message: the sampled files, already wrapped as untrusted. */
  userMessage: string;
}

/** One structured call of the workspace's `conventions` feature model. */
export interface ConventionsLlm {
  extract(workspaceId: string, req: ExtractionRequest): Promise<ConventionDraft[]>;
}
