import type { RepoConventions } from '@devdigest/shared';
import { CONVENTION_PATTERNS, CONVENTION_SAMPLES_N } from './constants.js';
import { applyBudget, planConventionFiles, toIndexSummary } from './helpers.js';
import type { ConventionFileSource, ConventionIndexReader, RepoLookup } from './ports.js';

export interface ConventionsServiceDeps {
  repos: RepoLookup;
  index: ConventionIndexReader;
  files: ConventionFileSource;
  log: { warn(obj: unknown, msg?: string): void };
}

const ALL_PATTERNS = CONVENTION_PATTERNS.flatMap((p) => [...p.patterns]);

/**
 * Repo conventions read model: repo-intel samples + convention files from the
 * clone. Read-only (no transactions); a missing clone is a partial result, not an error.
 */
export class ConventionsService {
  constructor(private readonly deps: ConventionsServiceDeps) {}

  /** Conventions of a repo; 404 outside the workspace. */
  async forRepo(workspaceId: string, repoId: string): Promise<RepoConventions> {
    const repo = await this.deps.repos.repoCoords(workspaceId, repoId);
    const state = await this.deps.index.getIndexState(repo.id);
    const samples = await this.deps.index
      .getConventionSamples(repo.id, CONVENTION_SAMPLES_N)
      .catch(() => [] as string[]);

    const ref = { owner: repo.owner, name: repo.name };
    let cloneAvailable = true;
    let listed: { path: string; bytes: number }[] = [];
    try {
      listed = await this.deps.files.listFiles(ref, ALL_PATTERNS);
    } catch {
      cloneAvailable = false;
      this.deps.log.warn({ repoId: repo.id }, 'conventions: clone not available');
    }

    const { toRead, omitted: planOmitted } = planConventionFiles(listed);
    const read: { path: string; source: (typeof toRead)[number]['source']; bytes: number; content: string }[] = [];
    for (const f of toRead) {
      try {
        const content = await this.deps.files.readFile(ref, f.path);
        if (content.length > 0) read.push({ ...f, content });
      } catch {
        // unreadable or escaped the checkout: skip
      }
    }
    const { files, omitted } = applyBudget(read);

    return {
      repo_id: repo.id,
      full_name: `${repo.owner}/${repo.name}`,
      index: toIndexSummary(state),
      samples: samples.slice(0, CONVENTION_SAMPLES_N),
      clone_available: cloneAvailable,
      files,
      omitted_files: [...planOmitted, ...omitted],
    };
  }
}
