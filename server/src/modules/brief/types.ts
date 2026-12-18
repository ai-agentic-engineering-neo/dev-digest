import type {
  BlastRadius,
  BriefErrorCode,
  BriefFileRef,
  BriefGeneration,
  PrRiskBrief,
  RiskSeverity,
  SmartDiffRole,
} from '@devdigest/shared';
import type { RedactionCounts } from '../_shared/redact.js';

export type { RedactionCounts };

export interface BriefPrRow {
  id: string;
  workspaceId: string;
  repoId: string;
  number: number;
  title: string;
  author: string;
  body: string | null;
  branch: string;
  base: string;
  headSha: string;
  filesHeadSha: string | null;
  additions: number;
  deletions: number;
  filesCount: number;
}

export interface BriefFileRow {
  path: string;
  additions: number;
  deletions: number;
  /** Patch text: only hunk-header numbers / dependency names are ever derived from it (AC-3). */
  patch: string | null;
}

export interface StoredIntentView {
  intent: string;
  in_scope: string[];
  out_of_scope: string[];
  head_sha: string | null;
  generated_at: string | null;
  issueTitles: string[];
}

export interface FindingRow {
  id: string;
  file: string;
  startLine: number;
  endLine: number;
  severity: string;
  title: string;
  status: string;
}

export interface FindingStatusRow {
  id: string;
  status: string;
}

export interface HunkFact {
  id: string;
  fileIndex: number;
  hunkIndex: number;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
}

export type SignalKind =
  | 'auth'
  | 'migration'
  | 'config'
  | 'dependency'
  | 'ci'
  | 'deleted_test'
  | 'public_surface'
  | 'scheduled_job'
  | 'large_pr';

export interface SignalFact {
  id: string;
  kind: SignalKind;
  /** Path of the signal's file; null for the file-less kinds. */
  file: string | null;
}

export interface DepFact {
  id: string;
  name: string;
  path: string;
  line: number | null;
}

export interface FileFact {
  id: string;
  path: string;
  role: SmartDiffRole;
  additions: number;
  deletions: number;
  hasPatch: boolean;
}

export interface FindingFact {
  id: string;
  file: string;
  startLine: number;
  endLine: number;
  severity: string;
  title: string;
}

export interface SymbolFact {
  id: string;
  name: string;
  file: string;
  callersTotal: number;
}

export interface CallerFact {
  id: string;
  name: string;
  file: string;
  line: number;
  symbolId: string;
}

export interface NamedFact {
  id: string;
  value: string;
}

export interface ScopeFact extends NamedFact {
  side: 'in' | 'out';
}

/** The deterministic fact object with stable ids (AC-8). */
export interface BriefFacts {
  pr: { title: string; author: string; branch: string; base: string; additions: number; deletions: number };
  description: string | null;
  files: FileFact[];
  hunks: HunkFact[];
  findings: FindingFact[];
  symbols: SymbolFact[];
  callers: CallerFact[];
  endpoints: NamedFact[];
  crons: NamedFact[];
  scopes: ScopeFact[];
  issues: NamedFact[];
  docs: NamedFact[];
  signals: SignalFact[];
  deps: DepFact[];
  intent: string | null;
  blast: { degraded: boolean; truncated: boolean; indexSha: string | null };
}

export interface GroundingContext {
  facts: BriefFacts;
  headSha: string;
  /** True only when line anchors may be produced (files revision proven, AC-5). */
  linesProven: boolean;
}

export interface TrimCounts {
  refs: number;
  explanations: number;
  reasons: number;
  focus: number;
  risks: number;
}

export interface ShedCounts {
  project_context: number;
  description: number;
  issues: number;
  callers: number;
  symbols: number;
  files: number;
  hunks: number;
  findings: number;
}

export interface GroundedBrief {
  summary: string | null;
  risks: PrRiskBrief['risks'];
  review_focus: PrRiskBrief['review_focus'];
  dropped: { risks: number; focus: number; text: number; paths: number };
  adjusted: { severity: number };
  redactionsOutput: RedactionCounts;
}

export interface FingerprintInput {
  promptVersion: string;
  schemaVersion: number;
  headSha: string;
  filesHeadSha: string | null;
  intentHeadSha: string | null;
  /** PR title (AC-26 item 2). */
  title: string;
  /** Description excerpt before redaction, first `MAX_DESCRIPTION_CHARS` chars (AC-1, AC-26 item 2); null when no body. */
  descriptionExcerpt: string | null;
  /** Intent `generated_at` ISO string (AC-26 item 3); null when no intent. */
  intentGeneratedAt: string | null;
  /** Linked issue titles from the intent sources (AC-26 item 4); sorted by `canonicalFingerprint`. */
  issueTitles: string[];
  blastIndexSha: string | null;
  findingStatuses: FindingStatusRow[];
  provider: string;
  model: string;
}

export interface Deadline {
  readonly atMs: number;
  remainingMs(nowMs: number): number;
}

export interface BriefRow {
  prId: string;
  generationId: string | null;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | null;
  requestedAt: Date | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  error: BriefErrorCode | null;
  attemptProvider: string | null;
  attemptModel: string | null;
  attemptTokensIn: number | null;
  attemptTokensOut: number | null;
  brief: PrRiskBrief | null;
  briefHeadSha: string | null;
  generatedAt: Date | null;
  provider: string | null;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  inputFingerprint: string | null;
  schemaVersion: number | null;
  leaseActive: boolean;
  dbNow: Date;
}

/** Terminal write: attempt group always; brief group only when `brief` is set (D5). */
export interface FinishInput {
  status: 'succeeded' | 'failed';
  error: BriefErrorCode | null;
  provider: string | null;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  brief: PrRiskBrief | null;
  briefHeadSha: string | null;
  generatedAt: string | null;
  costUsd: number | null;
  inputFingerprint: string | null;
}

export type { BlastRadius, BriefFileRef, BriefGeneration, RiskSeverity, SmartDiffRole };
