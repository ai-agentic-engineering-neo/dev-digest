import { describe, expect, it } from 'vitest';
import type { Skill } from '@devdigest/shared';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import { AppError, ExternalServiceError, httpStatusOf } from '../src/platform/errors.js';
import { ConventionsService } from '../src/modules/conventions/service.js';
import type { ConventionRecord, ExtractedConvention, RepoTarget } from '../src/modules/conventions/domain.js';
import type {
  ConventionPatch,
  ConventionsRepository,
  Logger,
  NewConvention,
  SkillCreator,
} from '../src/modules/conventions/ports.js';

const WS = 'ws1';
const REPO: RepoTarget = { id: 'r1', owner: 'acme', name: 'api', fullName: 'acme/api', defaultBranch: 'main' };

const FEES = "export function fee(x: number) {\n  if (x < 0) throw new ValidationError('negative');\n  return x * 0.02;\n}";
const NAMES = 'export const userName = 1;\nexport const orderTotal = 2;';

class InMemoryConventions implements ConventionsRepository {
  rows: ConventionRecord[] = [];
  inserted: NewConvention[] = [];
  private seq = 0;
  async findRepo(workspaceId: string, repoId: string) {
    return workspaceId === WS && repoId === REPO.id ? REPO : null;
  }
  async list(_ws: string, repoId: string) {
    const order = { pending: 0, accepted: 1, rejected: 2 } as const;
    return this.rows
      .filter((r) => r.repoId === repoId)
      .sort((a, b) => order[a.status] - order[b.status] || b.confidence - a.confidence);
  }
  async update(_ws: string, id: string, patch: ConventionPatch) {
    const row = this.rows.find((r) => r.id === id);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }
  async deletePending(_ws: string, repoId: string) {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => !(r.repoId === repoId && r.status === 'pending'));
    return before - this.rows.length;
  }
  async insertMany(rows: NewConvention[]) {
    this.inserted.push(...rows);
    const records = rows.map(
      (r): ConventionRecord => ({
        id: `c${++this.seq}`,
        repoId: r.repoId,
        rule: r.rule,
        category: r.category,
        evidencePath: r.evidencePath,
        evidenceSnippet: r.evidenceSnippet,
        evidenceStartLine: r.evidenceStartLine,
        evidenceEndLine: r.evidenceEndLine,
        headSha: r.headSha,
        confidence: r.confidence,
        status: 'pending',
        createdAt: new Date(),
      }),
    );
    this.rows.push(...records);
    return records;
  }
  transaction<T>(fn: (repo: ConventionsRepository) => Promise<T>) {
    return fn(this);
  }
}

class RecordingSkills implements SkillCreator {
  created: Array<Parameters<SkillCreator['create']>[1]> = [];
  async list() {
    return [{ name: 'repo-conventions' }];
  }
  async create(_ws: string, input: Parameters<SkillCreator['create']>[1]): Promise<Skill> {
    this.created.push(input);
    return { id: 's1', version: 1, ...input };
  }
}

const silent: Logger = { info: () => {}, warn: () => {} };

const grounded: ExtractedConvention = {
  rule: 'Throw ValidationError for invalid input',
  category: 'Errors',
  evidence_path: 'src/fees.ts',
  evidence_snippet: "if (x < 0) throw new ValidationError('negative');",
  confidence: 0.9,
};
const invented: ExtractedConvention = {
  rule: 'Use camelCase for variables',
  category: 'Naming',
  evidence_path: 'src/names.ts',
  evidence_snippet: 'const user_name = 1;',
  confidence: 0.7,
};
const outsideSamples: ExtractedConvention = { ...grounded, rule: 'Other', evidence_path: 'src/secret.ts' };

function setup(opts: { samples?: string[]; conventions?: ExtractedConvention[] } = {}) {
  const repo = new InMemoryConventions();
  const skills = new RecordingSkills();
  const llm = new MockLLMProvider('openai', {
    structuredBySchema: { ConventionExtraction: { conventions: opts.conventions ?? [grounded, invented, outsideSamples] } },
  });
  const git = new MockGitClient({
    head: 'sha123',
    files: { 'src/fees.ts': FEES, 'src/names.ts': NAMES, 'src/secret.ts': FEES, 'tsconfig.json': '{"strict": true}' },
  });
  const service = new ConventionsService({
    repo,
    git,
    repoIntel: { getConventionSamples: async () => opts.samples ?? ['src/fees.ts', 'src/names.ts'] },
    llm: async () => llm,
    resolveModel: async () => ({ provider: 'openai', model: 'cheap-model' }),
    skills,
    log: silent,
  });
  return { service, repo, skills, llm };
}

describe('ConventionsService.extract', () => {
  it('makes exactly one ConventionExtraction call with code-picked files', async () => {
    const { service, llm } = setup();
    await service.extract(WS, REPO.id);
    const calls = llm.calls.filter((c) => c.method === 'completeStructured');
    expect(calls).toHaveLength(1);
    const req = calls[0]!.req as { schemaName: string; model: string; maxRetries: number; messages: { content: string }[] };
    expect(req).toMatchObject({ schemaName: 'ConventionExtraction', model: 'cheap-model', maxRetries: 0 });
    const user = req.messages[1]!.content;
    expect(user).toContain('path="src/fees.ts" kind="sample"');
    expect(user).toContain('path="tsconfig.json" kind="config"');
    expect(user).not.toContain('src/secret.ts');
  });

  it('never stores candidates without evidence and reports the stats', async () => {
    const { service, repo } = setup();
    const res = await service.extract(WS, REPO.id);
    expect(repo.inserted.map((r) => r.rule)).toEqual([grounded.rule]);
    expect(repo.inserted[0]).toMatchObject({ headSha: 'sha123', evidenceStartLine: 2, evidenceEndLine: 2 });
    expect(res.stats).toEqual({ sampled_files: 2, proposed: 3, dropped_no_evidence: 2, skipped_duplicates: 0 });
    expect(res.items[0]).toMatchObject({
      status: 'pending',
      accepted: false,
      evidence_url: 'https://github.com/acme/api/blob/sha123/src/fees.ts#L2-L2',
    });
  });

  it('fails with 422 repo_not_indexed when there are no samples, without a model call', async () => {
    const { service, llm } = setup({ samples: [] });
    const err = await service.extract(WS, REPO.id).catch((e) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe('repo_not_indexed');
    expect(httpStatusOf(err)).toBe(422);
    expect(llm.calls).toHaveLength(0);
  });

  it('rejects a concurrent run for the same repo with 409', async () => {
    const { service } = setup();
    const first = service.extract(WS, REPO.id);
    const err = await service.extract(WS, REPO.id).catch((e) => e);
    expect(err.code).toBe('extraction_running');
    expect(httpStatusOf(err)).toBe(409);
    await first;
    // The lock is released afterwards.
    await expect(service.extract(WS, REPO.id)).resolves.toBeDefined();
  });

  it('maps a model failure to 502', async () => {
    const { service } = setup({ conventions: [{ ...grounded, confidence: 'high' as unknown as number }] });
    const err = await service.extract(WS, REPO.id).catch((e) => e);
    expect(err).toBeInstanceOf(ExternalServiceError);
    expect(err.statusCode).toBe(502);
  });

  it('re-scan keeps accepted and rejected candidates and skips their duplicates', async () => {
    const { service, repo } = setup({
      conventions: [
        grounded,
        { ...grounded, rule: 'Return the fee as x * 0.02', evidence_snippet: 'return x * 0.02;' },
      ],
    });
    const first = await service.extract(WS, REPO.id);
    expect(first.items).toHaveLength(2);
    await service.update(WS, first.items.find((i) => i.rule === grounded.rule)!.id, { status: 'accepted' });

    const second = await service.extract(WS, REPO.id);
    expect(second.stats.skipped_duplicates).toBe(1);
    expect(second.items.filter((i) => i.rule === grounded.rule)).toHaveLength(1);
    expect(second.items.find((i) => i.rule === grounded.rule)!.status).toBe('accepted');
    expect(repo.rows.filter((r) => r.status === 'pending')).toHaveLength(1);
  });

  it('re-scan skips a reworded rule that cites the same lines as a rejected one', async () => {
    // The mock keeps a reference to this array, so the second run sees the edit.
    const batch: ExtractedConvention[] = [grounded];
    const { service } = setup({ conventions: batch });
    const first = await service.extract(WS, REPO.id);
    await service.update(WS, first.items[0]!.id, { status: 'rejected' });

    batch[0] = { ...grounded, rule: `Reworded: ${grounded.rule}` };
    const second = await service.extract(WS, REPO.id);
    expect(second.stats.skipped_duplicates).toBe(1);
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.status).toBe('rejected');
  });
});

describe('ConventionsService review and skill', () => {
  it('update returns 404 for an unknown candidate', async () => {
    const { service } = setup();
    await expect(service.update(WS, 'nope', { status: 'accepted' })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('draft and create fail with no_accepted_conventions when nothing is accepted', async () => {
    const { service } = setup();
    await service.extract(WS, REPO.id);
    await expect(service.skillDraft(WS, REPO.id)).rejects.toMatchObject({ code: 'no_accepted_conventions' });
    await expect(
      service.createSkill(WS, REPO.id, { name: 'x', description: 'y', body: 'z' }),
    ).rejects.toMatchObject({ code: 'no_accepted_conventions' });
  });

  it('createSkill passes type convention, source extracted, evidence files and disabled by default', async () => {
    const { service, skills } = setup();
    const res = await service.extract(WS, REPO.id);
    await service.update(WS, res.items[0]!.id, { status: 'accepted' });

    const draft = await service.skillDraft(WS, REPO.id);
    expect(draft.name).toBe('api-conventions');
    expect(draft.body).toContain(grounded.rule);

    await service.createSkill(WS, REPO.id, { name: draft.name, description: draft.description, body: draft.body });
    expect(skills.created[0]).toMatchObject({
      type: 'convention',
      source: 'extracted',
      enabled: false,
      evidence_files: ['src/fees.ts'],
    });
  });
});
