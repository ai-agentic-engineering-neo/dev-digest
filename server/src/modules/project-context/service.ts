import type {
  ContextAttachment,
  ContextAttachmentList,
  ContextUsage,
  ProjectContextSnapshot,
  ProjectContextSnapshotDoc,
  SaveContextDocumentInput,
  SetContextAttachmentsInput,
  SpecFile,
} from '@devdigest/shared';
import { renderProjectDoc, type ProjectDoc } from '@devdigest/reviewer-core';
import { AppError, NotFoundError } from '../../platform/errors.js';
import { MAX_ATTACHMENTS, MAX_DOC_BYTES, SAVE_WRITE_FAILED_MESSAGE } from './constants.js';
import { buildExcerpt, docType, hasLoneSurrogate, validateAttachPath } from './helpers.js';
import { KeyedLock } from './keyed-lock.js';
import type { DocReadResult, ProjectContextDeps, SaveLog } from './ports.js';
import { resolveEffectiveSet } from './resolve.js';

type EffectiveItem = { path: string; origin: string; skillId: string | null };
type RepoRef = { id: string; clonePath: string | null };

/** Postgres unique violation, found anywhere in the Drizzle error cause chain. */
function isUniqueViolation(err: unknown): boolean {
  let cur: unknown = err;
  for (let depth = 0; cur && typeof cur === 'object' && depth < 5; depth++) {
    if ((cur as { code?: unknown }).code === '23505') return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

const invalidPath = (msg: string) => new AppError('invalid_context_path', msg, 400);
const writeFailed = () => new AppError('context_doc_write_failed', SAVE_WRITE_FAILED_MESSAGE, 500);
const notFoundDoc = () => new AppError('context_doc_not_found', 'Document not found', 404);
const notCloned = () => new AppError('repo_not_cloned', 'Repository is not cloned', 409);

/** Project Context use cases (F002). Files only through `deps.docs`, counts through `deps.tokens`. */
export class ProjectContextService {
  /** Serialises saves per repo + path (AC-25); in-process only (NFR-9). */
  private readonly lock = new KeyedLock();

  constructor(private readonly deps: ProjectContextDeps) {}

  // ---- repository documents -------------------------------------------------

  async listDocuments(ws: string, repoId: string): Promise<SpecFile[]> {
    const { root, files } = await this.discoverFor(ws, repoId);
    return Promise.all(
      files.map(async (f): Promise<SpecFile> => {
        const base = { path: f.path, type: docType(f.path), size: f.size };
        if (f.size > MAX_DOC_BYTES) {
          return { ...base, tokens: Math.ceil(f.size / 4), too_large: true, excerpt: '' };
        }
        const read = await this.deps.docs.readText(root, f.path, { maxBytes: MAX_DOC_BYTES });
        if (!read.ok) {
          return { ...base, tokens: read.reason === 'too_large' ? Math.ceil(f.size / 4) : 0, too_large: read.reason === 'too_large', excerpt: '' };
        }
        return { ...base, tokens: this.deps.tokens.count(read.text), too_large: false, excerpt: buildExcerpt(read.text) };
      }),
    );
  }

  /** Discovered document paths only; never reads file content (pr-risk-brief D8). */
  async listDocumentPaths(ws: string, repoId: string): Promise<string[]> {
    const { files } = await this.discoverFor(ws, repoId);
    return files.map((f) => f.path);
  }

  async getDocument(ws: string, repoId: string, path: string): Promise<SpecFile> {
    if (!validateAttachPath(path)) throw invalidPath('Invalid document path');
    const { root, files } = await this.discoverFor(ws, repoId);
    const f = files.find((x) => x.path === path);
    if (!f) throw new NotFoundError('Document not found');
    const base = { path, type: docType(path), size: f.size };
    if (f.size > MAX_DOC_BYTES) {
      return { ...base, tokens: Math.ceil(f.size / 4), too_large: true, excerpt: '', content: null, content_hash: null };
    }
    const read = await this.deps.docs.readTextVersioned(root, path, { maxBytes: MAX_DOC_BYTES });
    if (!read.ok) {
      return { ...base, tokens: 0, too_large: read.reason === 'too_large', excerpt: '', content: null, content_hash: null };
    }
    return {
      ...base,
      tokens: this.deps.tokens.count(read.text),
      too_large: false,
      excerpt: buildExcerpt(read.text),
      content: read.text,
      content_hash: read.hash,
    };
  }

  async saveDocument(
    ws: string,
    repoId: string,
    input: SaveContextDocumentInput,
    log: SaveLog,
  ): Promise<SpecFile> {
    const bytes = Buffer.byteLength(input.content, 'utf8');
    let outcome = 'saved';
    try {
      return await this.doSave(ws, repoId, input);
    } catch (err) {
      // Anything that is not an AppError may carry an fs path or text: never let it reach the handler.
      const safe = err instanceof AppError ? err : writeFailed();
      outcome = safe.code;
      throw safe;
    } finally {
      log.info({ repoId, path: input.path, bytes, outcome }, 'project-context save');
    }
  }

  private async doSave(ws: string, repoId: string, input: SaveContextDocumentInput): Promise<SpecFile> {
    const { path, expected_hash: expected } = input;
    if (!validateAttachPath(path)) throw invalidPath('Invalid document path');
    const { root, files } = await this.discoverFor(ws, repoId);
    const found = files.find((f) => f.path === path);
    if (!found) throw notFoundDoc();

    const data = Buffer.from(input.content, 'utf8');
    const tooLarge = () => new AppError('context_doc_too_large', 'Document is too large', 400);
    const notEditable = () => new AppError('context_doc_not_editable', 'Document cannot be edited', 400);
    if (data.length > MAX_DOC_BYTES) throw tooLarge();
    if (found.size > MAX_DOC_BYTES) throw notEditable();
    const pre = await this.deps.docs.readTextVersioned(root, path, { maxBytes: MAX_DOC_BYTES });
    if (!pre.ok) throw pre.reason === 'not_found' ? notFoundDoc() : notEditable();
    if (hasLoneSurrogate(input.content)) {
      throw new AppError('invalid_context_content', 'Document text is not valid UTF-8', 400);
    }

    return this.lock.run(`${repoId}:${path}`, async () => {
      const cur = await this.deps.docs.readTextVersioned(root, path, { maxBytes: MAX_DOC_BYTES });
      if (!cur.ok && cur.reason === 'not_found') throw notFoundDoc();
      if (!cur.ok || cur.hash !== expected) {
        throw new AppError('context_doc_conflict', 'The document changed on disk', 409);
      }
      const w = await this.deps.docs.writeText(root, path, data);
      if (!w.ok) {
        if (w.reason === 'invalid_path') throw invalidPath('Invalid document path');
        if (w.reason === 'not_found') throw notFoundDoc();
        throw writeFailed();
      }
      const fresh = await this.deps.docs.readTextVersioned(root, path, { maxBytes: MAX_DOC_BYTES });
      if (!fresh.ok) throw writeFailed();
      return {
        path,
        type: docType(path),
        size: data.length,
        tokens: this.deps.tokens.count(fresh.text),
        too_large: false,
        excerpt: buildExcerpt(fresh.text),
        content: fresh.text,
        content_hash: fresh.hash,
      };
    });
  }

  async usage(ws: string, repoId: string, path: string): Promise<ContextUsage> {
    if (!validateAttachPath(path)) throw invalidPath('Invalid document path');
    const repo = await this.requireRepo(ws, repoId);
    if (!repo.clonePath) throw notCloned();
    const counts = await this.deps.repo.usage(ws, repoId, path);
    return { path, ...counts };
  }

  // ---- agent / skill attachments --------------------------------------------

  async getAgentContext(ws: string, agentId: string, repoId: string): Promise<ContextAttachmentList> {
    await this.requireAgent(ws, agentId);
    const repo = await this.requireRepo(ws, repoId);
    return this.buildList(repo, await this.effectiveSetFor(ws, agentId, repoId));
  }

  async setAgentContext(
    ws: string,
    agentId: string,
    input: SetContextAttachmentsInput,
  ): Promise<ContextAttachmentList> {
    await this.requireAgent(ws, agentId);
    const repo = await this.requireRepo(ws, input.repo_id);
    const paths = this.dedupe(input.paths);
    const attached = (await this.deps.repo.agentDocs(ws, agentId, repo.id)).map((d) => d.path);
    await this.validateNewPaths(paths, attached, repo);
    await this.replaceWithRetry(() => this.deps.repo.replaceAgentDocs(ws, agentId, repo.id, paths));
    return this.getAgentContext(ws, agentId, repo.id);
  }

  async getSkillContext(ws: string, skillId: string, repoId: string): Promise<ContextAttachmentList> {
    const skill = await this.requireSkill(ws, skillId);
    const repo = await this.requireRepo(ws, repoId);
    return this.buildList(repo, await this.skillSet(ws, skill, repo.id));
  }

  async setSkillContext(
    ws: string,
    skillId: string,
    input: SetContextAttachmentsInput,
  ): Promise<ContextAttachmentList> {
    const skill = await this.requireSkill(ws, skillId);
    const repo = await this.requireRepo(ws, input.repo_id);
    const paths = this.dedupe(input.paths);
    const attached = (await this.deps.repo.skillDocs(ws, [skillId], repo.id)).map((d) => d.path);
    await this.validateNewPaths(paths, attached, repo);
    await this.replaceWithRetry(() => this.deps.repo.replaceSkillDocs(ws, skillId, repo.id, paths));
    return this.buildList(repo, await this.skillSet(ws, skill, repo.id));
  }

  // ---- run resolution ---------------------------------------------------------

  async resolveForRun(input: {
    workspaceId: string;
    agentId: string;
    repo: { id: string; clonePath: string | null };
  }): Promise<{ docs: ProjectDoc[]; snapshot: ProjectContextSnapshot }> {
    await this.requireAgent(input.workspaceId, input.agentId);
    await this.requireRepo(input.workspaceId, input.repo.id);
    const set = await this.effectiveSetFor(input.workspaceId, input.agentId, input.repo.id);
    const reads = await this.readAll(input.repo, set);
    const docs: ProjectDoc[] = [];
    const documents: ProjectContextSnapshotDoc[] = [];
    let total = 0;
    set.forEach((item, i) => {
      const r = reads[i]!;
      if (r.ok) {
        const doc = { path: item.path, text: r.text };
        const tokens = this.deps.tokens.count(r.text);
        docs.push(doc);
        total += tokens;
        documents.push({
          path: item.path,
          origin: item.origin,
          status: 'included',
          reason: null,
          tokens,
          text: renderProjectDoc(doc),
        });
      } else {
        documents.push({ path: item.path, origin: item.origin, status: 'skipped', reason: r.reason, tokens: null, text: null });
      }
    });
    return { docs, snapshot: { documents, total_tokens: total } };
  }

  // ---- internals ------------------------------------------------------------------

  /** The ONLY effective-set computation: used by the tab preview and by the run. */
  private async effectiveSetFor(ws: string, agentId: string, repoId: string): Promise<EffectiveItem[]> {
    const [agentDocs, skills] = await Promise.all([
      this.deps.repo.agentDocs(ws, agentId, repoId),
      this.deps.repo.promptSkillsOf(ws, agentId),
    ]);
    const skillDocs = await this.deps.repo.skillDocs(ws, skills.map((s) => s.skillId), repoId);
    return resolveEffectiveSet(
      agentDocs,
      skills.map((s) => ({
        skillId: s.skillId,
        name: s.name,
        docs: skillDocs.filter((d) => d.skillId === s.skillId),
      })),
    );
  }

  private async skillSet(ws: string, skill: { id: string; name: string }, repoId: string): Promise<EffectiveItem[]> {
    const docs = await this.deps.repo.skillDocs(ws, [skill.id], repoId);
    return resolveEffectiveSet([], [{ skillId: skill.id, name: skill.name, docs }]);
  }

  private async readAll(repo: RepoRef, set: EffectiveItem[]): Promise<DocReadResult[]> {
    const root = repo.clonePath;
    if (!root) return set.map(() => ({ ok: false, reason: 'not_found' }));
    return Promise.all(set.map((i) => this.deps.docs.readText(root, i.path, { maxBytes: MAX_DOC_BYTES })));
  }

  private async buildList(repo: RepoRef, set: EffectiveItem[]): Promise<ContextAttachmentList> {
    const reads = await this.readAll(repo, set);
    let total = 0;
    const items = set.map((s, order): ContextAttachment => {
      const r = reads[order]!;
      const base = { path: s.path, order, origin: s.origin, skill_id: s.skillId };
      if (!r.ok) return { ...base, status: 'skipped', reason: r.reason, tokens: null };
      const tokens = this.deps.tokens.count(r.text);
      total += tokens;
      return { ...base, status: 'included', reason: null, tokens };
    });
    return { repo_id: repo.id, items, total_tokens: total };
  }

  private async discoverFor(ws: string, repoId: string) {
    const repo = await this.requireRepo(ws, repoId);
    if (!repo.clonePath) throw notCloned();
    const files = await this.deps.docs.discover(repo.clonePath);
    if (!files) throw notCloned();
    return { root: repo.clonePath, files };
  }

  private dedupe(paths: string[]): string[] {
    const out = [...new Set(paths)];
    if (out.length > MAX_ATTACHMENTS) throw invalidPath(`At most ${MAX_ATTACHMENTS} documents can be attached`);
    return out;
  }

  /** Paths not already attached must be valid, discovered and readable-size (AC-41). */
  private async validateNewPaths(paths: string[], attached: string[], repo: RepoRef): Promise<void> {
    const have = new Set(attached);
    const fresh = paths.filter((p) => !have.has(p));
    if (fresh.length === 0) return;
    if (fresh.some((p) => !validateAttachPath(p))) throw invalidPath('Invalid document path');
    if (!repo.clonePath) throw notCloned();
    const files = await this.deps.docs.discover(repo.clonePath);
    if (!files) throw notCloned();
    const bySize = new Map(files.map((f) => [f.path, f.size]));
    for (const p of fresh) {
      const size = bySize.get(p);
      if (size === undefined) throw invalidPath('Document not found in the repository');
      if (size > MAX_DOC_BYTES) throw invalidPath('Document is too large to attach');
    }
  }

  /** `false` from the repository = owner/repo outside the workspace; a unique violation is retried once. */
  private async replaceWithRetry(write: () => Promise<boolean>): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        if (!(await write())) throw new NotFoundError();
        return;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        if (attempt >= 1) throw new AppError('conflict', 'Concurrent update, retry', 409);
      }
    }
  }

  private async requireRepo(ws: string, repoId: string): Promise<RepoRef> {
    const repo = await this.deps.repo.findRepo(ws, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    return repo;
  }

  private async requireAgent(ws: string, agentId: string): Promise<void> {
    if (!(await this.deps.repo.findAgent(ws, agentId))) throw new NotFoundError('Agent not found');
  }

  private async requireSkill(ws: string, skillId: string) {
    const skill = await this.deps.repo.findSkill(ws, skillId);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  }
}
