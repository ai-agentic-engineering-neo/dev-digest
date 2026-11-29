import type {
  CreateSkillInput,
  Skill,
  SkillSource,
  SkillImportFile,
  SkillImportPreview,
  SkillImportRequest,
  SkillVersion,
  UpdateSkillInput,
} from '@devdigest/shared';
import { NotFoundError, ValidationError } from '../../platform/errors.js';
import {
  INITIAL_SKILL_VERSION,
  MAX_ARCHIVE_ENTRIES,
  MAX_ARCHIVE_TEXT_BYTES,
  MAX_IMPORT_BYTES,
  MAX_SKILL_FILE_BYTES,
} from './constants.js';
import { importKindOf, isBodyChange, nameFromFilename, parseSkillMarkdown, planArchive } from './domain.js';
import type { ArchiveReader, SkillRepository } from './ports.js';

/**
 * Create input for other modules (e.g. conventions). Unlike the HTTP contract it
 * may claim any source and carry evidence files, so it is never built from a
 * request body directly.
 */
export interface InternalCreateSkillInput extends Omit<CreateSkillInput, 'source'> {
  source: SkillSource;
  evidence_files?: string[];
}

/** Narrow dependencies: only what these use cases call. Built in module.ts. */
export interface SkillsServiceDeps {
  skills: SkillRepository;
  archive: ArchiveReader;
}

/**
 * Application ring: skill use cases. CRUD with the versioning rule (a changed
 * body records a new immutable version) and the import preview, which reads an
 * upload in memory and saves nothing.
 */
export class SkillsService {
  constructor(private readonly deps: SkillsServiceDeps) {}

  list(workspaceId: string): Promise<Skill[]> {
    return this.deps.skills.list(workspaceId);
  }

  async get(workspaceId: string, id: string): Promise<Skill> {
    const skill = await this.deps.skills.getById(workspaceId, id);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  }

  /**
   * Only manual skills are enabled by default. Imported and extracted skills come
   * from untrusted text, so they stay disabled unless the caller enables them.
   */
  async create(workspaceId: string, input: CreateSkillInput | InternalCreateSkillInput): Promise<Skill> {
    const source = input.source ?? 'manual';
    const enabled = input.enabled ?? source === 'manual';
    const evidenceFiles = 'evidence_files' in input ? input.evidence_files : undefined;
    return this.deps.skills.transaction(async (skills) => {
      await this.assertNameFree(skills, workspaceId, input.name);
      return skills.insert(
        {
          workspaceId,
          name: input.name,
          description: input.description,
          type: input.type,
          source,
          body: input.body,
          enabled,
          ...(evidenceFiles ? { evidenceFiles } : {}),
        },
        INITIAL_SKILL_VERSION,
      );
    });
  }

  async update(workspaceId: string, id: string, patch: UpdateSkillInput): Promise<Skill> {
    return this.deps.skills.transaction(async (skills) => {
      const current = await skills.getById(workspaceId, id);
      if (!current) throw new NotFoundError('Skill not found');
      if (patch.name !== undefined && patch.name.toLowerCase() !== current.name.toLowerCase()) {
        await this.assertNameFree(skills, workspaceId, patch.name);
      }
      const bodyChanged = isBodyChange(current.body, patch.body);
      const updated = await skills.update(workspaceId, id, {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.type !== undefined ? { type: patch.type } : {}),
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(bodyChanged ? { body: patch.body!, version: current.version + 1 } : {}),
      });
      if (!updated) throw new NotFoundError('Skill not found');
      return updated;
    });
  }

  async delete(workspaceId: string, id: string): Promise<{ ok: true }> {
    const ok = await this.deps.skills.delete(workspaceId, id);
    if (!ok) throw new NotFoundError('Skill not found');
    return { ok: true };
  }

  async versions(workspaceId: string, id: string): Promise<SkillVersion[]> {
    await this.get(workspaceId, id);
    return this.deps.skills.listVersions(id);
  }

  /**
   * Read an uploaded .md / .zip / .skill and return an editable draft plus the
   * file list. Nothing is saved, written to disk or executed; the user confirms
   * the draft with `create({ source: 'imported_file' })`.
   */
  importPreview(req: SkillImportRequest): SkillImportPreview {
    const kind = importKindOf(req.filename);
    const bytes = decodeBase64(req.content_base64);
    if (bytes.byteLength > MAX_IMPORT_BYTES) {
      throw new ValidationError('File is too large', { size: bytes.byteLength, max: MAX_IMPORT_BYTES });
    }
    const fallbackName = nameFromFilename(req.filename);

    if (kind === 'markdown') {
      if (bytes.byteLength > MAX_SKILL_FILE_BYTES) {
        throw new ValidationError('Skill file is too large', { size: bytes.byteLength, max: MAX_SKILL_FILE_BYTES });
      }
      const { draft, warnings } = parseSkillMarkdown(bytes.toString('utf8'), fallbackName);
      const file: SkillImportFile = { path: req.filename, size: bytes.byteLength, status: 'core', reason: null };
      return { draft, files: [file], warnings };
    }

    const plan = planArchive(this.deps.archive.list(bytes, MAX_ARCHIVE_ENTRIES));
    if (!plan.core) {
      throw new ValidationError('No SKILL.md found at the archive root or in its top-level folder');
    }

    // Inflate only SKILL.md and references/*.md, each capped, all together capped.
    let budget = MAX_ARCHIVE_TEXT_BYTES;
    const read = (path: string): string => {
      const text = this.deps.archive.readText(bytes, path, Math.min(MAX_SKILL_FILE_BYTES, budget));
      budget -= Buffer.byteLength(text, 'utf8');
      return text;
    };
    const { draft, warnings } = parseSkillMarkdown(read(plan.core), fallbackName);
    for (const ref of plan.references) read(ref);
    if (plan.references.length > 0) {
      warnings.push(
        `${plan.references.length} reference file(s) are listed for context only and are not added to the skill body.`,
      );
    }
    return { draft, files: plan.files, warnings: [...plan.warnings, ...warnings] };
  }

  private async assertNameFree(skills: SkillRepository, workspaceId: string, name: string): Promise<void> {
    const existing = await skills.findByName(workspaceId, name);
    if (existing) throw new ValidationError('A skill with this name already exists', { field: 'name', name });
  }
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function decodeBase64(value: string): Buffer {
  const compact = value.replace(/\s+/g, '');
  if (compact.length === 0 || compact.length % 4 !== 0 || !BASE64.test(compact)) {
    throw new ValidationError('content_base64 is not valid base64');
  }
  return Buffer.from(compact, 'base64');
}
