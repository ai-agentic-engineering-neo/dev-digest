import type {
  EvalCase,
  EvalCaseInput,
  EvalExpectation,
  EvalRunStarted,
  Provider,
  SkillEvalImportBody,
  SkillEvalImportPreview,
  SkillEvalImportResult,
  SkillEvalOverview,
  EvalCaseFile,
} from '@devdigest/shared';
import { AppError, NotFoundError } from '../../platform/errors.js';
import {
  classifyImport,
  parseImportFiles,
  toCaseFile,
  type ClassifiedEntry,
  type ExistingCase,
  type ImportEntry,
} from './case-file.js';
import { defaultHostAgentId, inspectCase } from './helpers.js';
import { caseDto, skillRunSummaryDto } from './mappers.js';
import type { EvalRepository } from './repository.js';
import type { EvalRunExecutor } from './run-executor.js';
import type { EvalOwner } from './types.js';

type Logger = { error: (obj: unknown, msg?: string) => void };

/** The part of a skill a run freezes. */
export interface SkillUnderTest {
  id: string;
  name: string;
  description: string;
  version: number;
  body: string;
}

/** The part of an agent a skill run borrows as its host. */
export interface HostAgent {
  id: string;
  name: string;
  version: number;
  systemPrompt: string;
  provider: Provider;
  model: string;
  strategy: string;
}

const RECENT_RUNS = 10;

/** Skill-owned eval use cases: cases, case-file import/export, runs, overview. */
export class SkillEvalService {
  constructor(
    private repo: EvalRepository,
    private getSkill: (workspaceId: string, id: string) => Promise<SkillUnderTest | undefined>,
    private getAgent: (workspaceId: string, id: string) => Promise<HostAgent | undefined>,
    private listAgents: (workspaceId: string) => Promise<{ id: string; name: string }[]>,
    private executor: EvalRunExecutor,
    private clock: () => Date,
    private logger?: Logger,
  ) {}

  private async requireSkill(workspaceId: string, skillId: string): Promise<SkillUnderTest> {
    const skill = await this.getSkill(workspaceId, skillId);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  }

  private owner(skillId: string): EvalOwner {
    return { kind: 'skill', skillId };
  }

  // ---- cases ---------------------------------------------------------------

  async listCases(workspaceId: string, skillId: string): Promise<EvalCase[]> {
    await this.requireSkill(workspaceId, skillId);
    const [cases, last] = await Promise.all([
      this.repo.listSkillCases(workspaceId, skillId),
      this.repo.lastResults(this.owner(skillId)),
    ]);
    return cases.map((c) => caseDto(c, last.get(c.id)));
  }

  async createCase(workspaceId: string, skillId: string, input: EvalCaseInput): Promise<EvalCase> {
    await this.requireSkill(workspaceId, skillId);
    if (input.source_finding_id) {
      throw new AppError('invalid_case', 'Skill cases cannot come from a finding', 422, {
        field: 'source_finding_id',
      });
    }
    const expectations = input.expectations as EvalExpectation[];
    const check = inspectCase(input.input_diff, expectations);
    if (!check.ok) {
      throw new AppError(check.code, check.message, 422, check.code === 'invalid_case' ? { field: check.field } : undefined);
    }
    const row = await this.repo.withTx(async (tx) => {
      const created = await this.repo.insertCase(
        {
          workspaceId,
          agentId: null,
          skillId,
          name: input.name,
          status: 'confirmed',
          inputDiff: input.input_diff,
          inputFiles: check.files,
          prMeta: input.pr_meta,
          expectations,
          sourceFindingId: null,
          notes: input.notes ?? null,
        },
        tx,
      );
      await this.repo.bumpDatasetVersion(workspaceId, this.owner(skillId), tx);
      return created;
    });
    return caseDto(row, undefined);
  }

  // ---- import / export -----------------------------------------------------

  /** Cheap gates (size, JSON, version, count) run first, before any DB read. */
  private async classify(
    workspaceId: string,
    skillId: string,
    entries: ImportEntry[],
  ): Promise<ClassifiedEntry[]> {
    await this.requireSkill(workspaceId, skillId);
    const existing = await this.repo.listSkillCases(workspaceId, skillId);
    const byName = new Map<string, ExistingCase>(
      existing.map((c) => [c.name, { prMeta: c.prMeta, inputDiff: c.inputDiff, expectations: c.expectations }]),
    );
    return classifyImport(entries, byName, (diff, expectations) => {
      const check = inspectCase(diff, expectations);
      return check.ok ? check : { ok: false, field: check.field, message: check.message };
    });
  }

  async previewImport(workspaceId: string, skillId: string, body: SkillEvalImportBody): Promise<SkillEvalImportPreview> {
    const { entries } = parseImportFiles(body.files);
    return { items: (await this.classify(workspaceId, skillId, entries)).map((c) => c.item) };
  }

  async importCases(workspaceId: string, skillId: string, body: SkillEvalImportBody): Promise<SkillEvalImportResult> {
    const { entries } = parseImportFiles(body.files);
    const classified = await this.classify(workspaceId, skillId, entries);
    const replaceNames = new Set(body.replace);
    const record = (c: ClassifiedEntry) => {
      const p = c.parsed as EvalCaseFile;
      return {
        name: p.name,
        status: 'confirmed' as const,
        inputDiff: p.diff,
        inputFiles: c.inputFiles ?? [],
        prMeta: p.pr_meta,
        expectations: p.expectations as EvalExpectation[],
        sourceFindingId: null,
        notes: p.notes ?? null,
      };
    };
    const toInsert = classified.filter((c) => c.item.status === 'new').map(record);
    const toReplace = classified
      .filter((c) => c.item.status === 'changed' && replaceNames.has(c.item.name ?? ''))
      .map(record);
    const invalid = classified.filter((c) => c.item.status === 'invalid').length;
    const notApplied = classified.length - invalid - toInsert.length - toReplace.length;

    return this.repo.withTx(async (tx) => {
      const res = await this.repo.importCases(tx, workspaceId, skillId, toInsert, toReplace, this.clock());
      if (res.saved + res.replaced > 0) await this.repo.bumpDatasetVersion(workspaceId, this.owner(skillId), tx);
      return {
        saved: res.saved,
        replaced: res.replaced,
        skipped: notApplied + res.skipped,
        invalid,
        dataset_version: await this.repo.datasetVersion(this.owner(skillId), tx),
      };
    });
  }

  async exportCases(workspaceId: string, skillId: string): Promise<EvalCaseFile[]> {
    await this.requireSkill(workspaceId, skillId);
    const cases = await this.repo.listSkillCases(workspaceId, skillId);
    return cases.map(toCaseFile).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  // ---- runs ----------------------------------------------------------------

  async startRun(workspaceId: string, skillId: string, hostAgentId: string, trials: number): Promise<EvalRunStarted> {
    const skill = await this.requireSkill(workspaceId, skillId);
    const host = await this.getAgent(workspaceId, hostAgentId);
    if (!host) throw new NotFoundError('Agent not found');
    const owner = this.owner(skillId);
    // Disabled skill / unlinked skill / disabled host are all accepted on purpose.
    const runId = await this.repo.withTx(async (tx) => {
      const cases = await this.repo.confirmedCases(workspaceId, owner, tx);
      if (cases.length === 0) {
        throw new AppError('no_eval_cases', 'The skill has no eval cases', 422);
      }
      return this.repo.insertRun(
        {
          workspaceId,
          owner,
          hostAgentId: host.id,
          trials,
          datasetVersion: await this.repo.datasetVersion(owner, tx),
          agentVersion: host.version,
          provider: host.provider,
          model: host.model,
          strategy: host.strategy,
          snapshot: {
            system_prompt: host.systemPrompt,
            skills: [
              {
                id: skill.id,
                name: skill.name,
                description: skill.description,
                version: skill.version,
                body: skill.body,
              },
            ],
            cases: cases.map((c) => ({
              case_id: c.id,
              name: c.name,
              input_diff: c.inputDiff,
              pr_meta: c.prMeta,
              expectations: c.expectations,
            })),
            host: { id: host.id, name: host.name, version: host.version },
          },
        },
        tx,
      );
    });
    this.executor.execute(runId).catch((err) => {
      this.logger?.error({ err: (err as Error).message, runId }, 'skill eval run failed');
    });
    return { run_id: runId, status: 'running' };
  }

  async overview(workspaceId: string, skillId: string): Promise<SkillEvalOverview> {
    await this.requireSkill(workspaceId, skillId);
    const [datasetVersion, finished, recent, linked, agents] = await Promise.all([
      this.repo.datasetVersion(this.owner(skillId)),
      this.repo.skillFinishedRuns(workspaceId, skillId, 2),
      this.repo.skillRuns(workspaceId, skillId, RECENT_RUNS),
      this.repo.linkedAgentIds(workspaceId, skillId),
      this.listAgents(workspaceId),
    ]);
    const running = recent.find((r) => r.status === 'running');
    return {
      skill_id: skillId,
      dataset_version: datasetVersion,
      latest: finished[0] ? skillRunSummaryDto(finished[0]) : null,
      previous: finished[1] ? skillRunSummaryDto(finished[1]) : null,
      running: running ? skillRunSummaryDto(running) : null,
      recent_runs: recent.map(skillRunSummaryDto),
      linked_agent_ids: linked,
      default_host_agent_id: defaultHostAgentId(agents, new Set(linked)),
    };
  }
}
