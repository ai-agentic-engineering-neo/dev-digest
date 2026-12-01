import type {
  Intent,
  IntentEvidenceLevel,
  IntentRiskArea,
  IntentSource,
  RepoRef,
} from '@devdigest/shared';

/**
 * Intent Layer ports. They live in the consuming module (onion rule); adapters
 * under `src/adapters/**` import only this file from `modules/**`.
 */

/** Reads a doc file of a PR's repo. `null` = not found / refused. */
export interface RepoDocReader {
  readDoc(
    repo: RepoRef,
    headSha: string,
    prNumber: number,
    path: string,
    maxBytes: number,
  ): Promise<{ text: string; ref: 'head' | 'default-branch' } | null>;
}

export type DocUrlFailureReason =
  | 'not_https'
  | 'host_not_allowed'
  | 'private_address'
  | 'dns_failed'
  | 'too_many_redirects'
  | 'timeout'
  | 'too_large'
  | 'bad_content_type'
  | 'http_error';

export { isSafeDocPath, DOC_EXTENSIONS } from './doc-path.js';

/** `finalUrl` is origin + pathname only (never query or fragment). */
export type DocUrlResult =
  | { ok: true; text: string; finalUrl: string }
  | { ok: false; reason: DocUrlFailureReason };

/** SSRF-safe fetch of an allowlisted https doc URL as plain text. */
export interface DocUrlFetcher {
  fetchText(url: string, allowlist: readonly string[]): Promise<DocUrlResult>;
}

/** PR row subset the intent service needs (structurally satisfied by PullRow). */
export interface IntentPull {
  id: string;
  repoId: string;
  number: number;
  title: string;
  body: string | null;
  branch: string;
  base: string;
  headSha: string;
}

export interface IntentPrFile {
  path: string;
  additions: number;
  deletions: number;
  patch: string | null;
}

/** Stored `pr_intent` row shape (domain form). */
export interface StoredPrIntent extends Intent {
  risk_areas: IntentRiskArea[];
  head_sha: string | null;
  input_hash: string | null;
  evidence_level: IntentEvidenceLevel | null;
  model_confidence: number | null;
  sources: IntentSource[];
  provider: string | null;
  model: string | null;
  cost_usd: number | null;
  generated_at: Date | null;
}

export interface IntentStore {
  getPull(workspaceId: string, prId: string): Promise<IntentPull | undefined>;
  getRepo(
    workspaceId: string,
    repoId: string,
  ): Promise<{ owner: string; name: string; defaultBranch?: string } | undefined>;
  getPrFiles(prId: string): Promise<IntentPrFile[]>;
  getPrCommits(prId: string): Promise<{ sha: string; message: string }[]>;
  getIntent(prId: string): Promise<StoredPrIntent | undefined>;
  upsertIntent(prId: string, value: StoredPrIntent): Promise<void>;
}
