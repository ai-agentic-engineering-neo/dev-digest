import type { ContextFileContent, ContextListing } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { EXCLUDED_DIRS, MAX_CONTEXT_DOC_BYTES, TITLE_SCAN_BYTES } from './constants.js';
import { docTypeFor, estimateTokens, selectDocuments, titleFrom, type ContextRunRead } from './domain.js';
import type { CloneHead, ContextRepoLookup, DocFileSystem } from './ports.js';

const HEAD_CONCURRENCY = 16;

/** Lists the repository's own documents from its clone and reads them for previews and runs. */
export class ProjectContextService {
  constructor(
    private deps: {
      repos: ContextRepoLookup;
      fs: DocFileSystem;
      head: CloneHead;
      globs: readonly string[];
    },
  ) {}

  async list(workspaceId: string, repoId: string): Promise<ContextListing> {
    const { globs } = this.deps;
    const root = await this.cloneRoot(workspaceId, repoId);
    if (!root) return { documents: [], truncated: false, reason: 'no_clone', globs: [...globs] };
    const { files, truncated } = await this.select(root);
    const documents: ContextListing['documents'] = new Array(files.length);
    let next = 0;
    const worker = async () => {
      while (next < files.length) {
        const i = next++;
        const f = files[i];
        if (!f) continue;
        const head = (await this.deps.fs.readHead(root, f.path, TITLE_SCAN_BYTES)) ?? '';
        documents[i] = {
          path: f.path,
          type: docTypeFor(f.path),
          title: titleFrom(head, f.path),
          size_bytes: f.size,
          tokens: estimateTokens(f.size),
        };
      }
    };
    await Promise.all(Array.from({ length: Math.min(HEAD_CONCURRENCY, files.length) }, worker));
    return { documents, truncated, reason: null, globs: [...globs] };
  }

  async listedPaths(workspaceId: string, repoId: string): Promise<Set<string>> {
    const root = await this.cloneRoot(workspaceId, repoId);
    if (!root) return new Set();
    const { files } = await this.select(root);
    return new Set(files.map((f) => f.path));
  }

  async readFile(workspaceId: string, repoId: string, path: string): Promise<ContextFileContent> {
    const root = await this.cloneRoot(workspaceId, repoId);
    if (!root || !(await this.listedPaths(workspaceId, repoId)).has(path)) {
      throw new NotFoundError('Document not found');
    }
    const content = await this.deps.fs.read(root, path);
    if (content === null) throw new NotFoundError('Document not found');
    return { path, content };
  }

  async readForRun(workspaceId: string, repoId: string, paths: readonly string[]): Promise<ContextRunRead> {
    const repo = await this.deps.repos.getById(workspaceId, repoId);
    const root = repo?.clone_path && (await this.deps.fs.exists(repo.clone_path)) ? repo.clone_path : null;
    if (!repo || !root) {
      return { cloned: false, commit: null, docs: paths.map((path) => ({ path, content: null })) };
    }
    const docs = await Promise.all(
      paths.map(async (path) => ({ path, content: await this.deps.fs.read(root, path) })),
    );
    const commit = await this.deps.head({ owner: repo.owner, name: repo.name }).catch(() => null);
    return { cloned: true, commit, docs };
  }

  /** The clone directory, null when there is none; an unknown repository is a 404. */
  private async cloneRoot(workspaceId: string, repoId: string): Promise<string | null> {
    const repo = await this.deps.repos.getById(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    if (!repo.clone_path || !(await this.deps.fs.exists(repo.clone_path))) return null;
    return repo.clone_path;
  }

  private async select(root: string) {
    const all = await this.deps.fs.walk(root, { excludeDirs: EXCLUDED_DIRS, maxBytes: MAX_CONTEXT_DOC_BYTES });
    return selectDocuments(all, this.deps.globs);
  }
}
