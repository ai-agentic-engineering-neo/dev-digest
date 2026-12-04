/** Public facade of the conventions module: the only file other modules may import. */
import { ConventionExtraction, CONVENTIONS_PER_SCAN_MAX } from '@devdigest/shared';
import type { Container } from '../../platform/container.js';
import { renderPrompt } from '../../platform/prompts.js';
import { resolveFeatureModel } from '../settings/index.js';
import type { ConventionsLlm, RepoFiles } from './ports.js';
import { ConventionsService } from './service.js';

export { ConventionsService } from './service.js';

/** Build the conventions use cases from the composition root. */
export function createConventionsService(container: Container): ConventionsService {
  return new ConventionsService({
    store: container.conventionsRepo,
    files: gitRepoFiles(container),
    samples: container.repoIntel,
    llm: featureModelLlm(container),
  });
}

/** git.readFile throws on a missing file or a path escaping the clone: both mean "no file". */
function gitRepoFiles(container: Container): RepoFiles {
  return {
    async read(repo, path) {
      try {
        return await container.git.readFile({ owner: repo.owner, name: repo.name }, path);
      } catch {
        return null;
      }
    },
  };
}

/** One structured call of the workspace's `conventions` feature model (Settings). */
function featureModelLlm(container: Container): ConventionsLlm {
  return {
    async extract(workspaceId, req) {
      const choice = await resolveFeatureModel(container, workspaceId, 'conventions');
      const provider = await container.llm(choice.provider);
      const system = await renderPrompt('conventions.system.md', {
        max: String(CONVENTIONS_PER_SCAN_MAX),
      });
      const result = await provider.completeStructured<ConventionExtraction>({
        model: choice.model,
        schema: ConventionExtraction,
        schemaName: 'ConventionExtraction',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: req.userMessage },
        ],
        maxRetries: 1,
      });
      return result.data.conventions;
    },
  };
}
