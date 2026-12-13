import type { SmartDiff } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { buildSmartDiff, latestReviewPerAgent } from './domain.js';
import type { SmartDiffPullSource, SmartDiffReviewSource } from './ports.js';

export interface SmartDiffServiceDeps {
  pulls: SmartDiffPullSource;
  reviews: SmartDiffReviewSource;
}

/** Smart Diff use case. Read ports only: no model, GitHub or git call is possible. */
export class SmartDiffService {
  constructor(private deps: SmartDiffServiceDeps) {}

  /** The PR's files grouped by role, with the lines of each agent's latest review's findings. */
  async forPull(workspaceId: string, prId: string): Promise<SmartDiff> {
    const pr = await this.deps.pulls.getById(workspaceId, prId);
    if (!pr) throw new NotFoundError('Pull request not found');
    const [{ files }, reviews] = await Promise.all([
      this.deps.pulls.filesAndCommits(prId),
      this.deps.reviews.reviewsForPull(prId),
    ]);
    const findings = latestReviewPerAgent(reviews).flatMap((r) => r.findings);
    return buildSmartDiff(files, findings);
  }
}
