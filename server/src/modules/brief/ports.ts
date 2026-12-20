/**
 * What the brief service needs from outside. Each port is the narrowest shape the
 * service uses; the container wires the real modules behind them.
 */
import type {
  BlastRadius,
  FeatureModelChoice,
  LLMProvider,
  PrBrief,
  PrFile,
  PrIntentRecord,
  Provider,
  ReviewRecord,
} from '@devdigest/shared';

export interface BriefPulls {
  getById(
    workspaceId: string,
    id: string,
  ): Promise<{ id: string; repoId: string; title: string; body: string | null; headSha: string } | undefined>;
  filesAndCommits(prId: string): Promise<{ files: PrFile[] }>;
}

export type BriefIntentSource = (prId: string) => Promise<PrIntentRecord | undefined>;
export type BriefBlastSource = (workspaceId: string, prId: string) => Promise<BlastRadius>;

export interface BriefReviewSource {
  reviewsForPull(prId: string): Promise<ReviewRecord[]>;
}

export interface BriefAttachmentSource {
  enabledContextAttachments(workspaceId: string, repoId: string): Promise<{ agentId: string; path: string }[]>;
}

export interface BriefDocReader {
  readForRun(
    workspaceId: string,
    repoId: string,
    paths: readonly string[],
  ): Promise<{ cloned: boolean; docs: { path: string; content: string | null }[] }>;
}

export interface BriefStore {
  get(prId: string): Promise<PrBrief | undefined>;
  save(prId: string, brief: PrBrief): Promise<void>;
}

export interface TokenCounter {
  count(text: string): number;
}

/** An adapter built from a secret is injected as a resolver. */
export type LlmResolver = (provider: Provider) => Promise<LLMProvider>;
export type FeatureModelResolver = (workspaceId: string) => Promise<FeatureModelChoice>;

/** Structured log sink (pino-compatible). Never receives PR, issue or spec text. */
export interface Logger {
  info(obj: object, msg: string): void;
  warn(obj: object, msg: string): void;
}

export type Clock = () => Date;
