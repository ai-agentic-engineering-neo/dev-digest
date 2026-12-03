import type { Container } from '../../platform/container.js';
import type { Skill, SkillSource, SkillType } from '@devdigest/shared';
import { AppError } from '../../platform/errors.js';
import { SkillsRepository } from './repository.js';
import {
  coerceSkillType,
  parseSkillMarkdown,
  skillNameFromFilename,
  toSkillDto,
} from './helpers.js';
import { MAX_IMPORT_BYTES } from './constants.js';

/**
 * Skills service. Business logic for the Skills Lab page + per-agent Skills tab.
 * A skill = name + description + type + markdown body + enabled. Config changes
 * are versioned via `skill_versions` (repository).
 *
 * Agent-count is derived at read time from the `agent_skills` link table — no
 * counter column — so it stays in sync when an agent gets linked/unlinked from
 * any surface.
 */

export interface CreateSkillInput {
  name: string;
  description?: string;
  type: SkillType;
  source?: SkillSource;
  body: string;
  enabled?: boolean;
  evidenceFiles?: string[] | null;
}

export interface UpdateSkillInput {
  name?: string;
  description?: string;
  type?: SkillType;
  body?: string;
  enabled?: boolean;
  evidenceFiles?: string[] | null;
}

/** DTO returned by `/skills` list — includes dynamically-counted agents. */
export interface SkillWithAgentCount extends Skill {
  agent_count: number;
}

/** Linked-agent row returned by `/skills/:id/agents` for the preview panel. */
export interface LinkedAgent {
  agent_id: string;
  agent_name: string;
  order: number;
}

/** Preview returned by `/skills/import/preview` — editor pre-fills from this. */
export interface ImportPreview {
  parsed: {
    name: string;
    description: string;
    type: SkillType;
    body: string;
  };
  source: SkillSource;
  skippedFiles: string[];
  warnings: string[];
}

export class SkillsService {
  private repo: SkillsRepository;

  constructor(private container: Container) {
    this.repo = container.skillsRepo;
  }

  async list(workspaceId: string): Promise<SkillWithAgentCount[]> {
    const rows = await this.repo.list(workspaceId);
    const counts = await this.repo.agentCountsFor(
      workspaceId,
      rows.map((r) => r.id),
    );
    return rows.map((r) => ({
      ...toSkillDto(r),
      agent_count: counts.get(r.id) ?? 0,
    }));
  }

  async get(workspaceId: string, id: string): Promise<Skill | undefined> {
    const row = await this.repo.getById(workspaceId, id);
    return row ? toSkillDto(row) : undefined;
  }

  async create(workspaceId: string, input: CreateSkillInput): Promise<Skill> {
    const row = await this.repo.insert({
      workspaceId,
      name: input.name,
      description: input.description,
      type: input.type,
      source: input.source ?? 'manual',
      body: input.body,
      enabled: input.enabled,
      evidenceFiles: input.evidenceFiles ?? null,
    });
    return toSkillDto(row);
  }

  async update(
    workspaceId: string,
    id: string,
    patch: UpdateSkillInput,
  ): Promise<Skill | undefined> {
    const row = await this.repo.update(workspaceId, id, patch);
    return row ? toSkillDto(row) : undefined;
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    return this.repo.deleteById(workspaceId, id);
  }

  async linkedAgents(workspaceId: string, skillId: string): Promise<LinkedAgent[]> {
    const rows = await this.repo.linkedAgents(workspaceId, skillId);
    return rows.map((r) => ({
      agent_id: r.agent.id,
      agent_name: r.agent.name,
      order: r.order,
    }));
  }

  async listVersions(workspaceId: string, skillId: string) {
    const skill = await this.repo.getById(workspaceId, skillId);
    if (!skill) return undefined;
    return this.repo.listVersions(skillId);
  }

  /**
   * Preview an imported skill from a markdown payload. The DB write happens
   * only after the user confirms via `POST /skills` — this endpoint is
   * side-effect-free on purpose (the brief: "Save only after confirmation").
   *
   * Only `.md` is accepted. Archives (.zip) would need to unpack server-side
   * AND strip executable files without reading them — tracked but not in M1.
   * The route surfaces that rejection clearly so the UI can message it.
   */
  importPreview(file: { filename: string; content: string }): ImportPreview {
    const warnings: string[] = [];
    if (file.content.length > MAX_IMPORT_BYTES) {
      throw new AppError(
        'file_too_large',
        `Import is limited to ${Math.round(MAX_IMPORT_BYTES / 1024)}KB`,
        413,
      );
    }
    const name = file.filename.toLowerCase();
    if (name.endsWith('.zip') || name.endsWith('.tar') || name.endsWith('.tar.gz')) {
      throw new AppError(
        'archive_unsupported',
        'Archive import is not available yet — upload the SKILL.md directly. Executable files inside archives would be ignored, never run.',
        415,
      );
    }
    if (!name.endsWith('.md') && !name.endsWith('.markdown')) {
      throw new AppError(
        'invalid_file_type',
        'Only .md / .markdown files are supported',
        415,
      );
    }
    const { frontmatter, body } = parseSkillMarkdown(file.content);
    if (!body || body.trim().length === 0) {
      throw new AppError('empty_body', 'The skill body is empty', 422);
    }
    const parsedName = frontmatter.name?.trim() || skillNameFromFilename(file.filename);
    const parsedDescription = (frontmatter.description ?? '').trim();
    const parsedType = coerceSkillType(frontmatter.type?.toLowerCase());
    if (frontmatter.type && parsedType === 'custom' && frontmatter.type.toLowerCase() !== 'custom') {
      warnings.push(`Unknown type "${frontmatter.type}" — defaulted to "custom"`);
    }
    if (!frontmatter.description) {
      warnings.push('No description in frontmatter — add one before saving');
    }
    return {
      parsed: {
        name: parsedName,
        description: parsedDescription,
        type: parsedType,
        body,
      },
      // 'extracted' = parsed out of an uploaded file (vs. 'manual' = authored in the editor).
      source: 'extracted',
      skippedFiles: [],
      warnings,
    };
  }
}
