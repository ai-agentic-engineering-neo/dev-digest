/** The intent module's own types. The wire shape is mapped in `http/dto.ts`. */

export type Confidence = 'high' | 'medium' | 'low';

export type SourceKind =
  | 'title'
  | 'description'
  | 'branch'
  | 'commits'
  | 'paths'
  | 'diff'
  | 'issue'
  | 'doc'
  | 'external';

export type SourceStatus =
  | 'used'
  | 'empty'
  | 'not_fetched'
  | 'not_found'
  | 'unavailable'
  | 'too_large'
  | 'unsupported'
  | 'skipped_limit';

export interface IntentSource {
  kind: SourceKind;
  ref: string | null;
  status: SourceStatus;
  truncated: boolean;
}

/** What the model answered (before sanitizing) and what is kept of it (after). */
export interface IntentExtraction {
  intent: string;
  inScope: string[];
  outOfScope: string[];
  conflicts: string[];
}

export interface PrIntent extends IntentExtraction {
  prId: string;
  confidence: Confidence;
  sources: IntentSource[];
  headSha: string;
  /** Hash of the PR's own inputs: drives `stale`. */
  prHash: string;
  /** Hash of the inputs known before any GitHub call. */
  baseHash: string;
  /** Hash of all inputs, linked content included. */
  inputHash: string;
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  /** Null = unknown cost. */
  costUsd: number | null;
  computedAt: Date;
}

export interface RepoCoords {
  owner: string;
  name: string;
}

export interface ChangedFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

/** What the intent is derived from for a changed file: no changed or context lines. */
export interface FileOutline {
  path: string;
  additions: number;
  deletions: number;
  /** The hunk header lines of its diff, cleaned and cut (see `hunkHeaders`). */
  hunks: string[];
  /** Present only when the cut shortened one of `hunks`. */
  hunksCut?: true;
}

/** Everything stored about a pull request that the intent is derived from. */
export interface PullInputs {
  prId: string;
  repo: RepoCoords;
  number: number;
  title: string;
  body: string | null;
  branch: string;
  headSha: string;
  /** Commit messages, oldest first. */
  commits: string[];
  files: ChangedFile[];
}

/** The result of one linked document or issue. `text` is empty unless `status` is `used`. */
export interface LinkedResult {
  kind: 'doc' | 'issue';
  ref: string;
  status: SourceStatus;
  text: string;
  /** Set when no read was made (over a limit, not a text document). */
  notRead?: true;
}

/** One block of the model input, in priority order. */
export interface EvidenceBlock {
  kind: Exclude<SourceKind, 'external'>;
  ref: string | null;
  text: string;
}
