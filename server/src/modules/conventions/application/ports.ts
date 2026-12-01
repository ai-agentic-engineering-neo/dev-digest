import type { UnitOfWork } from '../../../kernel/ports.js';
import type { Convention, ConventionScan, NewConvention } from '../domain/convention.js';
import type { ProposedConvention } from '../domain/evidence.js';
import type { SourceFile } from '../domain/sample-input.js';

export type { Clock, Logger } from '../../../kernel/ports.js';

export interface ConventionRepository {
  /** Serialize writers of a repo's conventions until the transaction ends. */
  lockForWrite(workspaceId: string, repoId: string): Promise<void>;
  /** Ordered by confidence desc, path, id. */
  list(workspaceId: string, repoId: string): Promise<Convention[]>;
  /** null before the first successful scan. */
  findScan(workspaceId: string, repoId: string): Promise<ConventionScan | null>;
  findById(workspaceId: string, repoId: string, id: string): Promise<Convention | null>;
  /** Writes the editable fields: rule, status, accepted. */
  update(workspaceId: string, repoId: string, convention: Convention): Promise<Convention | null>;
  deletePending(workspaceId: string, repoId: string): Promise<void>;
  insertMany(workspaceId: string, repoId: string, items: NewConvention[]): Promise<void>;
  /** Stamps every row of the repo with the latest scan. */
  markScanned(workspaceId: string, repoId: string, scan: ConventionScan): Promise<void>;
}

/** Kernel UnitOfWork bound to this module's repository. */
export type ConventionsUnitOfWork = UnitOfWork<{ conventions: ConventionRepository }>;

export interface RepoCheckout {
  owner: string;
  name: string;
  fullName: string;
  /** null until the repo is cloned. */
  clonePath: string | null;
}

export interface RepoLookup {
  /** null when the repo is not in this workspace. */
  getCheckout(workspaceId: string, repoId: string): Promise<RepoCheckout | null>;
}

export interface SampleSource {
  /** Repo-relative paths, highest rank first. */
  getConventionSamples(repoId: string, n: number): Promise<string[]>;
}

export interface CloneReader {
  /** Throws when the file is missing or cannot be read safely. */
  readFile(repo: { owner: string; name: string }, path: string): Promise<string>;
  currentHead(repo: { owner: string; name: string }): Promise<string>;
}

export interface ModelChoice {
  provider: 'openai' | 'anthropic' | 'openrouter';
  model: string;
}

export interface FeatureModels {
  resolveFeatureModel(workspaceId: string, feature: 'conventions'): Promise<ModelChoice>;
}

export interface ConventionExtractor {
  /** Throws `config_error` or `conventions_extraction_failed`. */
  extract(input: { files: SourceFile[]; model: ModelChoice }): Promise<ProposedConvention[]>;
}

export interface SkillCreator {
  /** Throws `skill_name_taken`. */
  createExtracted(cmd: {
    workspaceId: string;
    name: string;
    description: string;
    body: string;
    type: 'convention';
    source: 'extracted';
    enabled: boolean;
  }): Promise<{ id: string; name: string }>;
}
