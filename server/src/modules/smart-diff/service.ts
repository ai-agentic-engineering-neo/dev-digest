import type { SmartDiff } from '@devdigest/shared';
import { buildSmartDiff } from '@devdigest/reviewer-core';
import { NotFoundError } from '../../platform/errors.js';
import type { SmartDiffRepository } from './repository.js';

/**
 * Smart Diff use case: classify the persisted files of one PR. Pure read — no
 * LLM, no GitHub. `head_sha` is the revision the stored files provably belong
 * to (null when unproven → the client never shows inline findings).
 */
export class SmartDiffService {
  constructor(private readonly store: Pick<SmartDiffRepository, 'findFiles'>) {}

  async get(workspaceId: string, prId: string): Promise<SmartDiff> {
    const stored = await this.store.findFiles(workspaceId, prId);
    if (!stored) throw new NotFoundError('Pull request not found');
    return buildSmartDiff(stored.files, {
      headSha: stored.filesHeadSha,
      findingLines: new Map(stored.files.map((f) => [f.path, f.findingLines])),
    });
  }
}
