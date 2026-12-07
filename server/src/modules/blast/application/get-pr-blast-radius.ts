import { NotFoundError } from '../../../kernel/errors.js';
import { mapBlast, type BlastMap } from '../domain/blast-map.js';
import type { BlastIndex, Logger, PullChangedFilesReader } from './ports.js';

/** Reads the prebuilt index once for a PR's changed files and groups the answer by symbol. No model. */
export class GetPrBlastRadius {
  constructor(
    private readonly deps: { pulls: PullChangedFilesReader; index: BlastIndex; logger: Logger },
  ) {}

  async execute(input: { workspaceId: string; prId: string }): Promise<BlastMap> {
    const { pulls, index, logger } = this.deps;
    const pull = await pulls.load(input.workspaceId, input.prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const flat = await index.getBlastRadius(pull.repoId, pull.files);
    const map = mapBlast(flat);

    logger.info(
      {
        prId: input.prId,
        repoId: pull.repoId,
        changedFiles: pull.files.length,
        symbols: map.changedSymbols.length,
        callers: map.downstream.reduce((n, g) => n + g.callers.length, 0),
        degraded: map.degraded,
        reason: map.reason,
        indexedSha: map.indexedSha,
      },
      'blast: read prebuilt repo-intel index',
    );
    return map;
  }
}
