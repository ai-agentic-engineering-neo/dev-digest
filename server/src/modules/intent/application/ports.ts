import type {
  ChangedFile,
  EvidenceBlock,
  IntentExtraction,
  PrIntent,
  PullInputs,
  RepoCoords,
  SourceStatus,
} from '../domain/intent.js';
import type { DocLink, IssueLink } from '../domain/links.js';

export type { Clock, Logger } from '../../../kernel/ports.js';
export type { ChangedFile };

export interface IntentRepository {
  /** null when the intent was never computed. */
  get(workspaceId: string, prId: string): Promise<PrIntent | null>;
  upsert(workspaceId: string, prId: string, intent: PrIntent): Promise<void>;
}

export interface PullEvidenceReader {
  /** null when the PR is not in this workspace. */
  load(workspaceId: string, prId: string): Promise<PullInputs | null>;
}

/** The PR a link was found for: the base of every access rule. */
export interface LinkContext {
  repo: RepoCoords;
  headSha: string;
}

export interface FetchedSource {
  /** Display name, with the git ref actually used for a document. */
  ref: string;
  status: SourceStatus;
  /** Empty unless `status` is `used`. */
  text: string;
}

/** Reads linked content of repositories of the PR repository's owner. Never throws. */
export interface LinkedSourceFetcher {
  fetchIssue(pr: LinkContext, link: IssueLink): Promise<FetchedSource>;
  fetchDoc(pr: LinkContext, link: DocLink): Promise<FetchedSource>;
}

export interface ModelChoice {
  provider: 'openai' | 'anthropic' | 'openrouter';
  model: string;
}

export interface FeatureModels {
  resolveFeatureModel(workspaceId: string, feature: 'review_intent'): Promise<ModelChoice>;
}

export interface ExtractionResult {
  extraction: IntentExtraction;
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

export interface IntentExtractor {
  /** One model call. Throws `config_error` or `intent_extraction_failed`. */
  extract(input: { blocks: EvidenceBlock[]; model: ModelChoice }): Promise<ExtractionResult>;
}

export interface Hasher {
  sha256(text: string): string;
}
