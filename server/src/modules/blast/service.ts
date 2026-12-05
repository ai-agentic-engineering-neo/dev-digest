import type { BlastRadius } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { MAX_CALLERS_PER_SYMBOL } from '../repo-intel/index.js';
import { emptyBlast, mapBlastResult } from './domain.js';
import type { BlastIntel, BlastPulls } from './ports.js';

export interface BlastServiceDeps {
  pulls: BlastPulls;
  intel: BlastIntel;
}

/** Blast radius use case. Read ports only: no LLM, GitHub or git call is possible. */
export class BlastService {
  constructor(private deps: BlastServiceDeps) {}

  /** The PR's blast map: one facade call over its stored files. */
  async forPull(workspaceId: string, prId: string): Promise<BlastRadius> {
    const pr = await this.deps.pulls.getById(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    const { files } = await this.deps.pulls.filesAndCommits(pr.id);
    if (files.length === 0) return emptyBlast('no_data');
    const result = await this.deps.intel.getBlastRadius(
      pr.repoId,
      files.map((f) => f.path),
    );
    return mapBlastResult(result, MAX_CALLERS_PER_SYMBOL);
  }
}
