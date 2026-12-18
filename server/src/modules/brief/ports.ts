import type {
  BlastRadius,
  FeatureModelChoice,
  LLMProvider,
} from '@devdigest/shared';
import type {
  BriefFileRow,
  BriefPrRow,
  BriefRow,
  FinishInput,
  FindingRow,
  FindingStatusRow,
  StoredIntentView,
} from './types.js';

/** Ports the brief module depends on (onion §5, D12). Implemented in `repository.ts` / `wiring.ts`. */

/** Storage; every lifecycle write is ONE conditional statement (D4). */
export interface BriefStore {
  getPr(workspaceId: string, prId: string): Promise<BriefPrRow | undefined>;
  getPrForJob(prId: string): Promise<BriefPrRow | undefined>;
  getPrFiles(prId: string): Promise<BriefFileRow[]>;
  getStoredIntent(prId: string): Promise<StoredIntentView | null>;
  getFindingsForHead(
    workspaceId: string,
    prId: string,
    filesHeadSha: string | null,
  ): Promise<{ reviewForHead: boolean; open: FindingRow[]; statuses: FindingStatusRow[] }>;
  readRow(prId: string): Promise<BriefRow | undefined>;
  claim(prId: string): Promise<{ generationId: string } | null>;
  markRunning(prId: string, generationId: string): Promise<boolean>;
  checkOwnership(
    prId: string,
    generationId: string,
  ): Promise<{ owned: boolean; headSha: string | null; filesHeadSha: string | null }>;
  readHeadSha(prId: string): Promise<string | null>;
  finish(prId: string, generationId: string, input: FinishInput): Promise<boolean>;
  failQueued(prId: string, generationId: string): Promise<boolean>;
  reapInterrupted(): Promise<number>;
}

export interface BlastReader {
  read(workspaceId: string, repoId: string, number: number): Promise<BlastRadius>;
}

/** `null` = discovery unavailable. */
export interface DocPathLister {
  list(workspaceId: string, repoId: string): Promise<string[] | null>;
}

export interface ModelResolver {
  choose(workspaceId: string): Promise<FeatureModelChoice>;
  resolve(choice: FeatureModelChoice): Promise<{ llm: LLMProvider; provider: string; model: string }>;
}

export interface JobQueue {
  enqueue(workspaceId: string, kind: string, payload: unknown): Promise<unknown>;
}

export interface Clock {
  /** Monotonic milliseconds for durations and the handler deadline (never compared to DB timestamps). */
  now(): number;
}

export interface TokenCounter {
  count(text: string): number;
}

export interface CostEstimator {
  estimate(model: string, tokensIn: number, tokensOut: number): number | null;
}

/** Logs carry ids, status, durations, counts, USD and error codes only. */
export interface RunLogger {
  info(fields: Record<string, string | number | boolean | null>, msg: string): void;
  warn(fields: Record<string, string | number | boolean | null>, msg: string): void;
}

/** Hex digest; implemented once in `wiring.ts` (D15). */
export type Sha256 = (text: string) => string;
