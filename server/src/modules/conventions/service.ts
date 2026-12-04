import type {
  ConventionCandidate,
  ExtractConventionsResult,
  UpdateConventionInput,
} from '@devdigest/shared';
import { ConflictError, NotFoundError } from '../../platform/errors.js';
import {
  CONFIG_CANDIDATES,
  SAMPLE_COUNT,
  buildUserMessage,
  truncateFile,
  verifyCandidates,
  type SampledFile,
} from './domain.js';
import type {
  ConventionRepo,
  ConventionStore,
  ConventionsLlm,
  RepoFiles,
  SampleSource,
} from './ports.js';

/**
 * Conventions use cases: sample the repo in code, ask the model once for house
 * rules, keep only the ones whose evidence really exists, and let the user
 * accept, reject or edit them.
 */
export class ConventionsService {
  private readonly store: ConventionStore;
  private readonly files: RepoFiles;
  private readonly samples: SampleSource;
  private readonly llm: ConventionsLlm;

  constructor(deps: {
    store: ConventionStore;
    files: RepoFiles;
    samples: SampleSource;
    llm: ConventionsLlm;
  }) {
    this.store = deps.store;
    this.files = deps.files;
    this.samples = deps.samples;
    this.llm = deps.llm;
  }

  async list(workspaceId: string, repoId: string): Promise<ConventionCandidate[]> {
    await this.getRepo(workspaceId, repoId);
    return this.store.listByRepo(workspaceId, repoId);
  }

  async extract(workspaceId: string, repoId: string): Promise<ExtractConventionsResult> {
    const repo = await this.getRepo(workspaceId, repoId);
    if (!repo.clonePath) {
      throw new ConflictError('The repository is not cloned yet');
    }

    const files = await this.sampleFiles(repo);
    if (files.length === 0) {
      throw new ConflictError('Nothing to analyze: index the repository first');
    }

    const drafts = await this.llm.extract(workspaceId, {
      repoName: repo.name,
      userMessage: buildUserMessage(`${repo.owner}/${repo.name}`, files),
    });
    const verified = verifyCandidates(drafts, files);
    const candidates = await this.store.replaceForRepo(workspaceId, repoId, verified);
    return { candidates, sampled_files: files.length };
  }

  async update(
    workspaceId: string,
    id: string,
    input: UpdateConventionInput,
  ): Promise<ConventionCandidate> {
    const updated = await this.store.update(workspaceId, id, {
      ...(input.rule !== undefined ? { rule: input.rule } : {}),
      ...(input.accepted !== undefined ? { accepted: input.accepted } : {}),
    });
    if (!updated) throw new NotFoundError('Convention not found');
    return updated;
  }

  /** Reject = discard: the candidate is removed (a re-scan may propose it again). */
  async remove(workspaceId: string, id: string): Promise<void> {
    if (!(await this.store.delete(workspaceId, id))) throw new NotFoundError('Convention not found');
  }

  async setAccepted(
    workspaceId: string,
    repoId: string,
    accepted: boolean,
  ): Promise<ConventionCandidate[]> {
    await this.getRepo(workspaceId, repoId);
    await this.store.setAcceptedForRepo(workspaceId, repoId, accepted);
    return this.store.listByRepo(workspaceId, repoId);
  }

  private async getRepo(workspaceId: string, repoId: string): Promise<ConventionRepo> {
    const repo = await this.store.findRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    return repo;
  }

  /** Config files that exist + the top-ranked source files; empty files skipped. */
  private async sampleFiles(repo: ConventionRepo): Promise<SampledFile[]> {
    const ranked = await this.samples.getConventionSamples(repo.id, SAMPLE_COUNT);
    const paths = [...new Set([...CONFIG_CANDIDATES, ...ranked])];
    const contents = await Promise.all(paths.map((p) => this.files.read(repo, p)));
    const out: SampledFile[] = [];
    paths.forEach((path, i) => {
      const content = contents[i];
      if (content && content.trim().length > 0) {
        out.push({ path, content: truncateFile(content) });
      }
    });
    return out;
  }
}
