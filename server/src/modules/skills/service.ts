import {
  SKILL_BODY_MAX,
  type Skill,
  type SkillImportPreview,
  type SkillImportRequest,
  type SkillInput,
  type SkillPatch,
  type SkillStats,
  type SkillVersion,
} from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import type { UnitOfWork } from '../../platform/unit-of-work.js';
import type { SkillsStore } from './ports.js';
import type { SkillsLogger, SkillTokenCounter } from './types.js';
import { isContentChange, toSkillDto, toSkillStatsDto, toSkillVersionDto } from './helpers.js';
import { INITIAL_SKILL_VERSION, STATS_RECENT_RUNS } from './constants.js';
import { renderSkillBlock } from '../_shared/skills-prompt.js';
import { parseSkillUpload, SkillImportError } from './domain/skill-import.js';

/** Collaborators, injected by the composition root (OA-A2). */
export interface SkillsServiceDeps {
  store: SkillsStore;
  uow: UnitOfWork;
  log: SkillsLogger;
  tokenizer: SkillTokenCounter;
}

/** Parsed create input (Zod defaults applied by the route schema). */
export type CreateSkillInput = Omit<SkillInput, 'type' | 'source'> &
  Required<Pick<SkillInput, 'type' | 'source'>>;

/**
 * skills — application service. A skill is reusable, text-only review
 * guidance: agents link it (agents module owns `agent_skills`), the review
 * run reads its text into the prompt. Content edits are versioned.
 */
export class SkillsService {
  constructor(private readonly deps: SkillsServiceDeps) {}

  async list(workspaceId: string): Promise<Skill[]> {
    const records = await this.deps.store.list(workspaceId);
    return records.map(toSkillDto);
  }

  async get(workspaceId: string, id: string): Promise<Skill> {
    const record = await this.deps.store.findById(workspaceId, id);
    if (!record) throw new NotFoundError('Skill not found');
    return toSkillDto(record);
  }

  /** Skill row + its v1 snapshot are one unit of work. */
  async create(workspaceId: string, input: CreateSkillInput): Promise<Skill> {
    const record = await this.deps.uow.run(async (tx) => {
      const created = await this.deps.store.insert(
        {
          workspaceId,
          name: input.name,
          description: input.description,
          type: input.type,
          source: input.source,
          body: input.body,
          // Imported text is someone else's instructions: off until a human enables it.
          enabled: input.enabled ?? input.source === 'manual',
          version: INITIAL_SKILL_VERSION,
        },
        tx,
      );
      await this.deps.store.snapshotVersion(created.id, created.version, created.body, tx);
      return created;
    });
    return toSkillDto(record);
  }

  /** Content change → version + 1 and a snapshot, atomically. Toggle only → no bump. */
  async update(workspaceId: string, id: string, patch: SkillPatch): Promise<Skill> {
    const record = await this.deps.uow.run(async (tx) => {
      const existing = await this.deps.store.findById(workspaceId, id, tx);
      if (!existing) return undefined;
      const bump = isContentChange(existing, patch);
      const updated = await this.deps.store.update(
        workspaceId,
        id,
        { ...patch, ...(bump ? { version: existing.version + 1 } : {}) },
        tx,
      );
      if (updated && bump) await this.deps.store.snapshotVersion(updated.id, updated.version, updated.body, tx);
      return updated;
    });
    if (!record) throw new NotFoundError('Skill not found');
    return toSkillDto(record);
  }

  /** Links and versions cascade. */
  async delete(workspaceId: string, id: string): Promise<void> {
    const ok = await this.deps.store.deleteById(workspaceId, id);
    if (!ok) throw new NotFoundError('Skill not found');
  }

  async listVersions(workspaceId: string, id: string): Promise<SkillVersion[]> {
    const record = await this.deps.store.findById(workspaceId, id);
    if (!record) throw new NotFoundError('Skill not found');
    const rows = await this.deps.store.listVersions(id);
    return rows.map(toSkillVersionDto);
  }

  /**
   * Stats tab: the exact prompt block + its token cost, the agents linking the
   * skill, and the runs whose traced prompt included it.
   */
  async stats(workspaceId: string, id: string): Promise<SkillStats> {
    const record = await this.deps.store.findById(workspaceId, id);
    if (!record) throw new NotFoundError('Skill not found');
    const block = renderSkillBlock(record);
    const [agents, usage] = await Promise.all([
      this.deps.store.agentUses(id),
      this.deps.store.runUsage(workspaceId, record, STATS_RECENT_RUNS),
    ]);
    return toSkillStatsDto(id, block, this.deps.tokenizer.count(block), agents, usage);
  }

  /**
   * Parse an upload into a preview. Persists nothing: the client saves with
   * POST /skills only after the user confirms.
   */
  previewImport(req: SkillImportRequest): SkillImportPreview {
    const bytes = Buffer.from(req.content_base64, 'base64');
    try {
      const preview = parseSkillUpload(req.filename, new Uint8Array(bytes));
      if (preview.body.length > SKILL_BODY_MAX) {
        throw new SkillImportError(`The skill body is longer than ${SKILL_BODY_MAX} characters`);
      }
      if (!preview.body) throw new SkillImportError('The skill body is empty');
      return preview;
    } catch (err) {
      if (err instanceof SkillImportError) {
        throw new AppError('skill_import_invalid', err.message, 422);
      }
      throw err;
    }
  }
}
