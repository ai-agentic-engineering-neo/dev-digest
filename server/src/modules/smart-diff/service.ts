import type { SmartDiffResponse } from '@devdigest/shared';
import { buildSmartDiff } from './helpers.js';
import type { FindingAnchorReader, PrFilesReader } from './ports.js';

export interface SmartDiffServiceDeps {
  prs: PrFilesReader;
  findings: FindingAnchorReader;
}

/**
 * Smart Diff use case. Never calls a model or GitHub: the deps deliberately
 * have no LLM, and the files are the persisted `pr_files` of the PR.
 */
export class SmartDiffService {
  constructor(private readonly deps: SmartDiffServiceDeps) {}

  /** The PR's files grouped by role with finding lines; 404 outside the workspace. */
  async forPull(workspaceId: string, prId: string): Promise<SmartDiffResponse> {
    const { detail } = await this.deps.prs.persistedDetail(workspaceId, prId);
    const anchors = await this.deps.findings.findingAnchorsForPull(prId);
    return buildSmartDiff(detail.files, anchors);
  }
}
