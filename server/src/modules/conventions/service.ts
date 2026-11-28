import { z } from 'zod';
import type {
  ConventionCandidate,
  ConventionsList,
  ConventionStatus,
  GitClient,
  LLMProvider,
  UpdateConventionBody,
} from '@devdigest/shared';
import { NotFoundError, ValidationError } from '../../platform/errors.js';
import { renderPrompt } from '../../platform/prompts.js';
import { wrapUntrusted } from '../../platform/prompt.js';
import type { RepoIntel } from '../repo-intel/types.js';
import type { Logger } from '../reviews/run-executor.js';
import type { ConventionsRepository } from './repository.js';
import { buildConventionSamples } from './samples.js';
import { verifyConventionCandidates, type RawConventionCandidate } from './evidence.js';
import { MAX_OUTPUT_CANDIDATES, RANKED_FILE_COUNT } from './constants.js';

/**
 * Shape the model must return for one `completeStructured` call (spec Design
 * → Extraction flow, step 3). Not a `@devdigest/shared` contract: this is the
 * raw, untrusted LLM output, never returned by any route — only
 * `verifyConventionCandidates`'s output (`VerifiedCandidate`) ever reaches the
 * DB or the API.
 */
const ConventionExtractionOutput = z.object({
  candidates: z
    .array(
      z.object({
        category: z.string(),
        rule: z.string(),
        evidence_path: z.string(),
        evidence_snippet: z.string(),
        confidence: z.number(),
      }),
    )
    .max(MAX_OUTPUT_CANDIDATES),
});

/** Resolves the `conventions` feature's current provider/model and returns a ready-to-use LLM. */
export type GetLlmForFeature = (
  workspaceId: string,
  feature: 'conventions',
) => Promise<{ llm: LLMProvider; model: string }>;

/**
 * Conventions Extractor service (server/specs/2026-11-28-conventions-extractor.md).
 * The model is resolved PER CALL (not cached at construction) via `getLlmForFeature`,
 * since the workspace's Settings override can change between calls.
 */
export class ConventionsService {
  constructor(
    private repo: ConventionsRepository,
    private git: GitClient,
    private repoIntel: RepoIntel,
    private getLlmForFeature: GetLlmForFeature,
  ) {}

  /** Runs the extraction synchronously (one model call) and returns the fresh list. */
  async extract(workspaceId: string, repoId: string, logger?: Logger): Promise<ConventionsList> {
    const repoRow = await this.requireRepo(workspaceId, repoId);
    if (!repoRow.clonePath) {
      throw new ValidationError('Repo is not cloned yet', { code: 'no_clone' });
    }

    const rankedPaths = await this.repoIntel.getConventionSamples(repoId, RANKED_FILE_COUNT);
    const samples = await buildConventionSamples(repoRow.clonePath, rankedPaths);
    if (samples.length === 0) {
      throw new ValidationError('Index the repo before extracting conventions', {
        code: 'not_indexed',
      });
    }

    const { llm, model } = await this.getLlmForFeature(workspaceId, 'conventions');

    const systemPrompt = await renderPrompt('conventions.system.md', {
      max_candidates: String(MAX_OUTPUT_CANDIDATES),
    });
    const userMessage = samples.map((s) => wrapUntrusted(s.path, s.content)).join('\n\n');

    const result = await llm.completeStructured({
      model,
      schema: ConventionExtractionOutput,
      schemaName: 'ConventionExtraction',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
    });

    const { verified, droppedCount } = verifyConventionCandidates(
      result.data.candidates as RawConventionCandidate[],
      samples,
    );
    if (droppedCount > 0) {
      // Operational signal only (spec step 4) — never surfaced to the DB or the API response.
      logger?.warn({ repoId, droppedCount }, 'conventions: dropped unverified candidates');
    }

    const sourceSha = await this.safeCurrentHead(repoRow.owner, repoRow.name);

    return this.repo.replaceScan(
      workspaceId,
      repoId,
      { sampleFileCount: samples.length, sourceSha, model },
      verified,
    );
  }

  /** The latest scan (or `null`) plus the repo's current candidates. */
  async list(workspaceId: string, repoId: string): Promise<ConventionsList> {
    await this.requireRepo(workspaceId, repoId);
    return this.repo.latestScanAndCandidates(workspaceId, repoId);
  }

  /** Edit `rule` and/or `status` on one candidate. */
  async updateOne(
    workspaceId: string,
    repoId: string,
    conventionId: string,
    patch: UpdateConventionBody,
  ): Promise<ConventionCandidate> {
    await this.requireRepo(workspaceId, repoId);
    const row = await this.repo.updateOne(workspaceId, repoId, conventionId, patch);
    if (!row) throw new NotFoundError('Convention not found');
    return row;
  }

  /** Bulk `status` update over `ids` (e.g. "Deselect all"). */
  async updateMany(
    workspaceId: string,
    repoId: string,
    ids: string[],
    status: ConventionStatus,
  ): Promise<ConventionsList> {
    await this.requireRepo(workspaceId, repoId);
    await this.repo.updateMany(workspaceId, repoId, ids, status);
    return this.repo.latestScanAndCandidates(workspaceId, repoId);
  }

  // ---- internals ------------------------------------------------------------

  private async requireRepo(workspaceId: string, repoId: string) {
    const row = await this.repo.getRepo(workspaceId, repoId);
    if (!row) throw new NotFoundError('Repo not found');
    return row;
  }

  /** `source_sha` is best-effort (spec step 5): a shallow/detached clone can fail `currentHead`. */
  private async safeCurrentHead(owner: string, name: string): Promise<string | null> {
    try {
      return await this.git.currentHead({ owner, name });
    } catch {
      return null;
    }
  }
}
