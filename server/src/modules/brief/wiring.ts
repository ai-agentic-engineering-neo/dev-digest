import { createHash } from 'node:crypto';
import { estimateCost } from '../../adapters/index.js';
import type { Container } from '../../platform/container.js';
import { BlastRepository } from '../blast/repository.js';
import { BlastService } from '../blast/service.js';
import { pickAvailableLLM, resolveFeatureModel } from '../settings/feature-models.js';
import { BriefGenerationRunner } from './generate.js';
import type { BlastReader, DocPathLister, ModelResolver, RunLogger, Sha256 } from './ports.js';
import { BriefRepository } from './repository.js';
import { BriefService } from './service.js';

/** Hex SHA-256, implemented once (D15) and shared by the service and the runner. */
const sha256: Sha256 = (text) => createHash('sha256').update(text).digest('hex');

function createBlastReader(container: Container): BlastReader {
  const service = new BlastService({
    prs: new BlastRepository(container.db),
    intel: {
      getBlastRadius: (repoId, files, opts) => container.repoIntel.getBlastRadius(repoId, files, opts),
    },
  });
  return { read: (workspaceId, repoId, number) => service.get(workspaceId, repoId, number) };
}

function createDocPathLister(container: Container): DocPathLister {
  return {
    list: async (workspaceId, repoId) => {
      try {
        return await container.projectContext.listDocumentPaths(workspaceId, repoId);
      } catch {
        return null;
      }
    },
  };
}

function createModelResolver(container: Container): ModelResolver {
  return {
    choose: (workspaceId) => resolveFeatureModel(container, workspaceId, 'risk_brief'),
    resolve: async (choice) => {
      const picked = await pickAvailableLLM(choice, (p) => container.llmSingleShot(p));
      return { llm: picked.llm, provider: picked.choice.provider, model: picked.choice.model };
    },
  };
}

/** Module composition root: builds the service with its concrete adapters (routes and `app.ts`). */
export function createBriefService(container: Container): BriefService {
  return new BriefService({
    store: new BriefRepository(container.db),
    jobs: container.jobs,
    blast: createBlastReader(container),
    model: createModelResolver(container),
    sha256,
  });
}

export function createBriefRunner(container: Container, log: RunLogger): BriefGenerationRunner {
  return new BriefGenerationRunner({
    store: new BriefRepository(container.db),
    blast: createBlastReader(container),
    docs: createDocPathLister(container),
    model: createModelResolver(container),
    tokens: container.tokenizer,
    cost: { estimate: estimateCost },
    log,
    clock: { now: () => Date.now() },
    sha256,
  });
}
