import type {
  ConventionCandidate,
  ConventionList,
  ConventionSkillDraft,
  CreateConventionSkillInput,
  ExtractConventionsResult,
  GitClient,
  Skill,
  UpdateConventionInput,
} from '@devdigest/shared';
import { AppError, ExternalServiceError, NotFoundError } from '../../platform/errors.js';
import {
  CONFIG_MAX_BYTES,
  EXTRACTION_SCHEMA_NAME,
  EXTRACTION_TIMEOUT_MS,
  MAX_CONFIG_FILES,
  SAMPLE_COUNT,
  SAMPLE_MAX_BYTES,
  SAMPLE_MAX_LINES,
} from './constants.js';
import {
  ConventionExtraction,
  buildExtractionPrompt,
  buildSkillDraft,
  configCandidates,
  dedupeAgainst,
  scannedAt,
  toCandidate,
  truncateFile,
  verifyCandidates,
  type RepoTarget,
  type SourceFile,
} from './domain.js';
import type {
  ConventionSampler,
  ConventionsRepository,
  LlmFactory,
  Logger,
  ModelResolver,
  SkillCreator,
} from './ports.js';

/** Narrow dependencies: only what these use cases call. Built in module.ts. */
export interface ConventionsServiceDeps {
  repo: ConventionsRepository;
  git: Pick<GitClient, 'currentHead' | 'readFile'>;
  repoIntel: ConventionSampler;
  llm: LlmFactory;
  resolveModel: ModelResolver;
  skills: SkillCreator;
  log: Logger;
}

/**
 * Application ring: the conventions extractor. One run = code picks the files,
 * one model call proposes candidates, code verifies the evidence, then the
 * survivors replace the repo's pending candidates. Review decisions and the
 * skill built from accepted candidates live here too.
 */
export class ConventionsService {
  /** Repos with a run in progress (`workspaceId:repoId`), for the 409 rule. */
  private readonly running = new Set<string>();

  constructor(private readonly deps: ConventionsServiceDeps) {}

  async list(workspaceId: string, repoId: string): Promise<ConventionList> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const records = await this.deps.repo.list(workspaceId, repoId);
    return { items: records.map((r) => toCandidate(r, repo)), scanned_at: scannedAt(records) };
  }

  async extract(workspaceId: string, repoId: string): Promise<ExtractConventionsResult> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const key = `${workspaceId}:${repoId}`;
    if (this.running.has(key)) {
      throw new AppError('extraction_running', 'An extraction is already running for this repository');
    }
    this.running.add(key);
    try {
      return await this.runExtraction(workspaceId, repo);
    } finally {
      this.running.delete(key);
    }
  }

  async update(workspaceId: string, id: string, patch: UpdateConventionInput): Promise<ConventionCandidate> {
    const record = await this.deps.repo.update(workspaceId, id, {
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.rule !== undefined ? { rule: patch.rule } : {}),
    });
    if (!record) throw new NotFoundError('Convention not found');
    const repo = await this.requireRepo(workspaceId, record.repoId);
    return toCandidate(record, repo);
  }

  async skillDraft(workspaceId: string, repoId: string): Promise<ConventionSkillDraft> {
    const repo = await this.requireRepo(workspaceId, repoId);
    const records = await this.deps.repo.list(workspaceId, repoId);
    if (!records.some((r) => r.status === 'accepted')) throw noAccepted();
    const taken = (await this.deps.skills.list(workspaceId)).map((s) => s.name);
    return buildSkillDraft(records, repo, taken);
  }

  /**
   * Decision 6: the skill is created here, through the skills module, with the
   * provenance a client cannot claim. Saved disabled unless the user enabled it.
   */
  async createSkill(workspaceId: string, repoId: string, input: CreateConventionSkillInput): Promise<Skill> {
    await this.requireRepo(workspaceId, repoId);
    const accepted = (await this.deps.repo.list(workspaceId, repoId)).filter((r) => r.status === 'accepted');
    if (accepted.length === 0) throw noAccepted();
    return this.deps.skills.create(workspaceId, {
      name: input.name,
      description: input.description,
      body: input.body,
      enabled: input.enabled ?? false,
      type: 'convention',
      source: 'extracted',
      evidence_files: [...new Set(accepted.map((r) => r.evidencePath))],
    });
  }

  // -------------------------------------------------------------- internals

  private async requireRepo(workspaceId: string, repoId: string): Promise<RepoTarget> {
    const repo = await this.deps.repo.findRepo(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repo not found');
    return repo;
  }

  private async runExtraction(workspaceId: string, repo: RepoTarget): Promise<ExtractConventionsResult> {
    const ref = { owner: repo.owner, name: repo.name };
    const samples = await this.deps.repoIntel.getConventionSamples(repo.id, SAMPLE_COUNT);
    if (samples.length === 0) {
      throw new AppError('repo_not_indexed', 'Index the repository first');
    }
    const headSha = await this.deps.git.currentHead(ref).catch(() => null);
    const files = await this.collectFiles(ref, samples);
    const sampled = files.filter((f) => f.kind === 'sample').length;
    if (sampled === 0) {
      throw new AppError('repo_not_indexed', 'The sampled files could not be read; re-index the repository');
    }

    const { provider, model } = await this.deps.resolveModel(workspaceId);
    const result = await this.callModel(provider, model, repo.fullName, files);

    const { kept, dropped } = verifyCandidates(result.data.conventions, files);

    const stored = await this.deps.repo.transaction(async (tx) => {
      const existing = await tx.list(workspaceId, repo.id);
      const decided = existing
        .filter((r) => r.status !== 'pending')
        .map((r) => ({
          rule: r.rule,
          evidencePath: r.evidencePath,
          startLine: r.evidenceStartLine,
          endLine: r.evidenceEndLine,
        }));
      const { fresh, skipped } = dedupeAgainst(kept, decided);
      await tx.deletePending(workspaceId, repo.id);
      await tx.insertMany(
        fresh.map((c) => ({
          workspaceId,
          repoId: repo.id,
          rule: c.rule,
          category: c.category,
          evidencePath: c.evidencePath,
          evidenceSnippet: c.evidenceSnippet,
          evidenceStartLine: c.startLine,
          evidenceEndLine: c.endLine,
          headSha,
          confidence: c.confidence,
        })),
      );
      return { records: await tx.list(workspaceId, repo.id), skipped };
    });

    const stats = {
      sampled_files: sampled,
      proposed: result.data.conventions.length,
      dropped_no_evidence: dropped,
      skipped_duplicates: stored.skipped,
    };
    this.deps.log.info(
      {
        repoId: repo.id,
        ...stats,
        config_files: files.length - sampled,
        provider,
        model: result.model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        costUsd: result.costUsd,
      },
      'conventions extracted',
    );
    return {
      items: stored.records.map((r) => toCandidate(r, repo)),
      scanned_at: scannedAt(stored.records),
      stats,
    };
  }

  /** Samples first (budgeted), then up to MAX_CONFIG_FILES existing config files. Unreadable files are skipped. */
  private async collectFiles(ref: { owner: string; name: string }, samples: string[]): Promise<SourceFile[]> {
    const files: SourceFile[] = [];
    for (const path of samples) {
      const raw = await this.readOrNull(ref, path);
      if (raw === null) continue;
      const t = truncateFile(raw, { maxLines: SAMPLE_MAX_LINES, maxBytes: SAMPLE_MAX_BYTES });
      files.push({ path, kind: 'sample', ...t });
    }
    let configs = 0;
    for (const path of configCandidates(samples)) {
      if (configs >= MAX_CONFIG_FILES) break;
      const raw = await this.readOrNull(ref, path);
      if (raw === null) continue;
      files.push({ path, kind: 'config', ...truncateFile(raw, { maxBytes: CONFIG_MAX_BYTES }) });
      configs++;
    }
    return files;
  }

  /** A missing file reads as `null` (the real client throws, the mock returns ''). */
  private async readOrNull(ref: { owner: string; name: string }, path: string): Promise<string | null> {
    try {
      const text = await this.deps.git.readFile(ref, path);
      return text.trim().length > 0 ? text : null;
    } catch {
      return null;
    }
  }

  private async callModel(provider: Parameters<LlmFactory>[0], model: string, repoFullName: string, files: SourceFile[]) {
    const llm = await this.deps.llm(provider);
    try {
      return await llm.completeStructured({
        model,
        schema: ConventionExtraction,
        schemaName: EXTRACTION_SCHEMA_NAME,
        messages: buildExtractionPrompt(repoFullName, files),
        maxRetries: 0,
        timeoutMs: EXTRACTION_TIMEOUT_MS,
      });
    } catch (err) {
      this.deps.log.warn({ err, provider, model }, 'conventions extraction: model call failed');
      throw new ExternalServiceError(
        `The model (${provider}/${model}) did not return a valid answer. Run the extraction again or pick another model in Settings → Feature Models.`,
        { provider, model },
      );
    }
  }
}

function noAccepted(): AppError {
  return new AppError('no_accepted_conventions', 'Accept at least one convention first');
}
