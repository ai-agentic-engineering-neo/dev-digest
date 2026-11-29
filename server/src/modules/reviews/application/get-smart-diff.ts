import { NotFoundError } from '../../../kernel/errors.js';
import { buildSmartDiff, type SmartDiffPlan } from '../domain/smart-diff.js';
import type { SmartDiffReader } from './ports.js';

/** Files of a PR grouped by role, with finding lines. Path rules only: no model call. */
export class GetSmartDiff {
  constructor(private readonly deps: { reader: SmartDiffReader }) {}

  async execute({ workspaceId, prId }: { workspaceId: string; prId: string }): Promise<SmartDiffPlan> {
    const { reader } = this.deps;
    if (!(await reader.pullExists(workspaceId, prId))) {
      throw new NotFoundError('Pull request not found');
    }
    const [files, reviews] = await Promise.all([
      reader.listFiles(workspaceId, prId),
      reader.listReviewFindings(workspaceId, prId),
    ]);
    return buildSmartDiff(files, reviews);
  }
}
