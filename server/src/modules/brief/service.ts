import { AppError, NotFoundError } from '../../platform/errors.js';
import { BRIEF_JOB_KIND } from './constants.js';
import { computeBriefFingerprint, deriveLatestGeneration, staleReasons } from './domain/lifecycle.js';
import { buildFingerprintInput } from './fingerprint.js';
import type { BriefPrRow } from './types.js';
import type { BriefGenerateAccepted, PrBriefState } from '@devdigest/shared';
import type { BlastReader, BriefStore, JobQueue, ModelResolver, Sha256 } from './ports.js';

export interface BriefServiceDeps {
  store: Pick<
    BriefStore,
    | 'getPr'
    | 'getPrFiles'
    | 'getStoredIntent'
    | 'getFindingsForHead'
    | 'readRow'
    | 'claim'
    | 'failQueued'
    | 'reapInterrupted'
  >;
  jobs: JobQueue;
  blast: BlastReader;
  model: ModelResolver;
  sha256: Sha256;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Brief state read, generation claim + enqueue, boot reaper (AC-24..AC-30, AC-34, AC-35, AC-38). */
export class BriefService {
  constructor(private readonly d: BriefServiceDeps) {}

  /** D7: a non-UUID id is a 400 from here; ownership next: unknown or foreign PR is a 404 (AC-38). */
  private async ownedPr(workspaceId: string, prId: string) {
    if (!UUID_RE.test(prId)) throw new AppError('invalid_pr_id', 'Invalid pull request id', 400);
    const pr = await this.d.store.getPr(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    return pr;
  }

  /** AC-26: current fingerprint via the same builder, hash and port as the runner; null when an input is unreadable. */
  private async currentFingerprint(workspaceId: string, pr: BriefPrRow): Promise<string | null> {
    try {
      const [intent, blast, found, choice] = await Promise.all([
        this.d.store.getStoredIntent(pr.id),
        this.d.blast.read(workspaceId, pr.repoId, pr.number),
        this.d.store.getFindingsForHead(workspaceId, pr.id, pr.filesHeadSha),
        this.d.model.choose(workspaceId),
      ]);
      return computeBriefFingerprint(
        buildFingerprintInput({
          pr,
          intent,
          blastIndexSha: blast.index_sha ?? null,
          findingStatuses: found.statuses,
          choice,
        }),
        this.d.sha256,
      );
    } catch {
      return null;
    }
  }

  async getState(workspaceId: string, prId: string): Promise<PrBriefState> {
    const pr = await this.ownedPr(workspaceId, prId);
    const row = await this.d.store.readRow(prId);
    const brief = row?.brief ?? null;
    const current = brief && row?.inputFingerprint ? await this.currentFingerprint(workspaceId, pr) : null;
    const stale_reasons = staleReasons({
      brief,
      prHeadSha: pr.headSha,
      storedFingerprint: row?.inputFingerprint ?? null,
      currentFingerprint: current,
    });
    return {
      brief,
      latest_generation: row ? deriveLatestGeneration(row) : null,
      stale: stale_reasons.length > 0,
      stale_reasons,
      pr_head_sha: pr.headSha,
    };
  }

  async requestGeneration(workspaceId: string, prId: string): Promise<BriefGenerateAccepted> {
    await this.ownedPr(workspaceId, prId);
    for (let attempt = 0; attempt < 2; attempt++) {
      const claimed = await this.d.store.claim(prId);
      if (claimed) {
        try {
          await this.d.jobs.enqueue(workspaceId, BRIEF_JOB_KIND, { prId, generationId: claimed.generationId });
        } catch {
          await this.d.store.failQueued(prId, claimed.generationId);
          throw new AppError('brief_enqueue_failed', 'Could not queue the generation', 503);
        }
        return { generation_id: claimed.generationId, status: 'queued' };
      }
      // Single flight: an active lease is returned as is; if it just expired, claim once more.
      const row = await this.d.store.readRow(prId);
      if (row?.generationId && row.leaseActive && (row.status === 'queued' || row.status === 'running')) {
        return { generation_id: row.generationId, status: row.status };
      }
    }
    throw new AppError('brief_busy', 'Generation could not be started, try again', 503);
  }

  /** Boot reaper: every queued/running row belongs to a dead process (single API instance per DB). */
  reapInterrupted(): Promise<number> {
    return this.d.store.reapInterrupted();
  }
}
