import type { SmartDiff } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { buildSmartDiff, selectFindingLocations } from './domain.js';
import type { SmartDiffRepository } from './ports.js';

/** Narrow dependencies: only what the use case calls. Built in module.ts. */
export interface SmartDiffServiceDeps {
  repo: SmartDiffRepository;
}

/** Application ring: the role-grouped diff of a PR. Reads only; no model or GitHub call (R7). */
export class SmartDiffService {
  constructor(private readonly deps: SmartDiffServiceDeps) {}

  async get(workspaceId: string, prId: string): Promise<SmartDiff> {
    const { repo } = this.deps;
    const pull = await repo.findPull(workspaceId, prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const [files, rows] = await Promise.all([
      repo.listFiles(workspaceId, prId),
      repo.listFindingRows(workspaceId, prId),
    ]);
    return buildSmartDiff(files, selectFindingLocations(rows));
  }
}
