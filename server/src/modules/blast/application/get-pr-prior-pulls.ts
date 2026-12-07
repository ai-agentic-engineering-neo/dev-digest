import { NotFoundError } from '../../../kernel/errors.js';
import { COMMITS_PER_FILE, mergePriorPulls, selectHistoryPaths, type PriorPull } from '../domain/prior-pulls.js';
import type { Logger, PriorPullsSource, PullHistoryContextReader } from './ports.js';

/** Merged PRs that touched the PR's changed files on its base branch. One source call, no model. */
export class GetPrPriorPulls {
  constructor(
    private readonly deps: { pulls: PullHistoryContextReader; source: PriorPullsSource; logger: Logger },
  ) {}

  async execute(input: { workspaceId: string; prId: string }): Promise<PriorPull[]> {
    const { pulls, source, logger } = this.deps;
    const pull = await pulls.load(input.workspaceId, input.prId);
    if (!pull) throw new NotFoundError('Pull request not found');

    const paths = selectHistoryPaths(pull.files);
    if (paths.length === 0) return [];

    const histories = await source.list({ owner: pull.owner, name: pull.name }, pull.base, paths, COMMITS_PER_FILE);
    const result = mergePriorPulls(histories, { currentNumber: pull.number });

    logger.info(
      { prId: input.prId, repoId: pull.repoId, files: paths.length, prs: result.length },
      'blast: prior PRs read from GitHub',
    );
    return result;
  }
}
