import type {
  CreateSkillInput,
  Skill,
  SkillImportPreview,
  SkillImportRequest,
  SkillVersion,
  SkillVersionSummary,
  UpdateSkillInput,
} from '@devdigest/shared';
import { ConflictError, NotFoundError } from '../../platform/errors.js';
import type { ArchiveReader, SkillPatch, SkillStore } from './ports.js';
import {
  SkillImportError,
  nextSkillVersion,
  parseSkillMarkdown,
  pickSkillEntry,
  requiresVetting,
} from './domain.js';
import { IMPORT_EXTENSIONS, MAX_IMPORT_BYTES } from './constants.js';

/**
 * Skills use cases: workspace-scoped CRUD with body versioning, and the import
 * preview (parse an uploaded .md / .zip; persists nothing).
 */
export class SkillsService {
  private readonly store: SkillStore;
  private readonly archive: ArchiveReader;

  constructor(deps: { store: SkillStore; archive: ArchiveReader }) {
    this.store = deps.store;
    this.archive = deps.archive;
  }

  list(workspaceId: string): Promise<Skill[]> {
    return this.store.list(workspaceId);
  }

  async get(workspaceId: string, id: string): Promise<Skill> {
    const skill = await this.store.getById(workspaceId, id);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  }

  async create(workspaceId: string, input: CreateSkillInput): Promise<Skill> {
    await this.assertNameFree(workspaceId, input.name);
    const source = input.source ?? 'manual';
    return this.store.insert({
      workspaceId,
      name: input.name,
      description: input.description,
      type: input.type,
      source,
      body: input.body,
      // Someone else's instructions stay off until a human enables them.
      enabled: requiresVetting(source) ? false : (input.enabled ?? true),
    });
  }

  async update(workspaceId: string, id: string, input: UpdateSkillInput): Promise<Skill> {
    const existing = await this.get(workspaceId, id);
    if (input.name !== undefined && input.name !== existing.name) {
      await this.assertNameFree(workspaceId, input.name);
    }
    const version = nextSkillVersion(existing, input);
    const patch: SkillPatch = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.body !== undefined ? { body: input.body } : {}),
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(version !== undefined ? { version } : {}),
    };
    const updated = await this.store.update(workspaceId, id, patch);
    if (!updated) throw new NotFoundError('Skill not found');
    return updated;
  }

  async delete(workspaceId: string, id: string): Promise<void> {
    const ok = await this.store.delete(workspaceId, id);
    if (!ok) throw new NotFoundError('Skill not found');
  }

  async listVersions(workspaceId: string, id: string): Promise<SkillVersionSummary[]> {
    await this.get(workspaceId, id);
    return this.store.listVersions(id);
  }

  async getVersion(workspaceId: string, id: string, version: number): Promise<SkillVersion> {
    await this.get(workspaceId, id);
    const row = await this.store.getVersion(id, version);
    if (!row) throw new NotFoundError('Skill version not found');
    return row;
  }

  /** Parse an uploaded .md or .zip into a skill core. Nothing is persisted. */
  previewImport(req: SkillImportRequest): SkillImportPreview {
    const filename = req.filename.trim();
    const ext = IMPORT_EXTENSIONS.find((e) => filename.toLowerCase().endsWith(e));
    if (!ext) {
      throw new SkillImportError(
        `Unsupported file type "${filename}". Upload a .md file or a .zip archive.`,
      );
    }
    const bytes = Buffer.from(req.content_base64, 'base64');
    if (bytes.length === 0) throw new SkillImportError('The uploaded file is empty.');
    if (bytes.length > MAX_IMPORT_BYTES) {
      throw new SkillImportError(`The uploaded file is larger than ${MAX_IMPORT_BYTES / 1_048_576} MB.`);
    }

    if (ext === '.md') {
      const parsed = parseSkillMarkdown(new TextDecoder('utf-8').decode(bytes), filename);
      return { ...parsed, source_file: filename, ignored_files: [] };
    }

    let entries;
    try {
      entries = this.archive.readMarkdownEntries(bytes);
    } catch (err) {
      throw new SkillImportError((err as Error).message);
    }
    const chosen = pickSkillEntry(entries.markdown.map((m) => m.path));
    const entry = entries.markdown.find((m) => m.path === chosen)!;
    const parsed = parseSkillMarkdown(entry.text, chosen);
    const otherMarkdown = entries.markdown.filter((m) => m.path !== chosen).map((m) => m.path);
    return {
      ...parsed,
      source_file: chosen,
      ignored_files: [...otherMarkdown, ...entries.ignored].sort(),
    };
  }

  private async assertNameFree(workspaceId: string, name: string): Promise<void> {
    const clash = await this.store.findByName(workspaceId, name);
    if (clash) {
      throw new ConflictError(`A skill named "${name}" already exists.`, { field: 'name' });
    }
  }
}
