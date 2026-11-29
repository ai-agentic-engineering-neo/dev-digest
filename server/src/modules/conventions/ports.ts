import type { ConventionStatus, LLMProvider, Provider, Skill } from '@devdigest/shared';
import type { ConventionRecord, RepoTarget } from './domain.js';

/** Application ring: what the conventions use cases need from the outside, in domain types. */

export interface NewConvention {
  workspaceId: string;
  repoId: string;
  rule: string;
  category: string | null;
  evidencePath: string;
  evidenceSnippet: string;
  evidenceStartLine: number;
  evidenceEndLine: number;
  headSha: string | null;
  confidence: number;
}

export interface ConventionPatch {
  status?: ConventionStatus;
  rule?: string;
}

export interface ConventionsRepository {
  /** The repo, scoped to the workspace. */
  findRepo(workspaceId: string, repoId: string): Promise<RepoTarget | null>;
  /** The repo's candidates: pending first, then accepted, then rejected; confidence desc within. */
  list(workspaceId: string, repoId: string): Promise<ConventionRecord[]>;
  update(workspaceId: string, id: string, patch: ConventionPatch): Promise<ConventionRecord | null>;
  /** Deletes the repo's `pending` candidates; returns how many. */
  deletePending(workspaceId: string, repoId: string): Promise<number>;
  insertMany(rows: NewConvention[]): Promise<ConventionRecord[]>;
  /** Runs `fn` atomically with a repository bound to the transaction. */
  transaction<T>(fn: (repo: ConventionsRepository) => Promise<T>): Promise<T>;
}

/** The slice of RepoIntel the extractor uses (decision 1: code picks the files). */
export interface ConventionSampler {
  getConventionSamples(repoId: string, n: number): Promise<string[]>;
}

/** The workspace's model for the `conventions` feature (Settings → Feature Models). */
export type ModelResolver = (workspaceId: string) => Promise<{ provider: Provider; model: string }>;

/** Builds the provider client lazily: API keys are resolved at call time. */
export type LlmFactory = (provider: Provider) => Promise<LLMProvider>;

/** Skill creation through the skills module's public API (decision 6). */
export interface SkillCreator {
  list(workspaceId: string): Promise<Pick<Skill, 'name'>[]>;
  create(
    workspaceId: string,
    input: {
      name: string;
      description: string;
      body: string;
      enabled: boolean;
      type: 'convention';
      source: 'extracted';
      evidence_files: string[];
    },
  ): Promise<Skill>;
}

/** Structured log sink (Fastify's logger satisfies it). */
export interface Logger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}
