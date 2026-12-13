import type {
  Agent,
  EvalCase,
  EvalExpectation,
  EvalRunSummary,
  Finding,
  FindingRecord,
  LLMProvider,
  Review,
  StructuredRequest,
  StructuredResult,
} from '@devdigest/shared';
import type {
  CaseResultWrite,
  EvalAgents,
  EvalCaseStore,
  EvalPulls,
  EvalRunStore,
  EvalSkills,
  FindingSource,
  FrozenCase,
  Logger,
  NewCaseValues,
  NewEvalRun,
  RunFinish,
} from '../../src/modules/eval/ports.js';

/** In-memory ports for EvalService unit tests. */

export const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,2 +10,3 @@',
  ' keep',
  '+added one',
  '+added two',
  '',
].join('\n');

export const WS = 'ws-1';

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };

export function makeAgent(over: Partial<Agent> = {}): Agent {
  return {
    id: 'agent-1',
    name: 'Agent One',
    provider: 'openrouter',
    model: 'm-1',
    system_prompt: 'You are a reviewer.',
    strategy: 'single-pass',
    enabled: true,
    version: 3,
    ...over,
  } as Agent;
}

export function makeCase(id: string, over: Partial<EvalCase> = {}): EvalCase {
  const expected: EvalExpectation[] = [{ file: 'src/a.ts', start_line: 11 }];
  return {
    id,
    owner_id: 'agent-1',
    name: `case ${id}`,
    kind: 'must_find',
    status: 'active',
    version: 1,
    input_diff: DIFF,
    input_meta: { title: 'PR title', body: 'PR body' },
    expected_output: expected,
    notes: null,
    source_finding_id: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    last_result: null,
    ...over,
  };
}

export class FakeCaseStore implements EvalCaseStore {
  rows = new Map<string, EvalCase>();
  bySource = new Map<string, { id: string; owner_id: string }>();
  constructor(cases: EvalCase[] = []) {
    for (const c of cases) this.rows.set(c.id, c);
  }
  async listForAgent(_ws: string, agentId: string) {
    return [...this.rows.values()].filter((c) => c.owner_id === agentId);
  }
  async get(_ws: string, id: string) {
    return this.rows.get(id);
  }
  async bySourceFinding(_ws: string, findingId: string) {
    return this.bySource.get(findingId);
  }
  async insert(_ws: string, agentId: string, v: NewCaseValues) {
    const c = makeCase(`new-${this.rows.size + 1}`, { ...v, owner_id: agentId });
    this.rows.set(c.id, c);
    return c;
  }
  async update(_ws: string, id: string, patch: Partial<EvalCase>) {
    const cur = this.rows.get(id);
    if (!cur) return undefined;
    const next = { ...cur, ...patch, version: cur.version + 1 } as EvalCase;
    this.rows.set(id, next);
    return next;
  }
  async remove(_ws: string, id: string) {
    return this.rows.delete(id);
  }
  async activeForAgent(_ws: string, agentId: string) {
    return [...this.rows.values()].filter((c) => c.owner_id === agentId && c.status === 'active');
  }
  async countByAgent() {
    return [];
  }
}

export class FakeRunStore implements EvalRunStore {
  running = false;
  started: { values: NewEvalRun; frozen: readonly FrozenCase[] }[] = [];
  results: { runId: string; position: number; result: CaseResultWrite }[] = [];
  finished: { runId: string; values: RunFinish }[] = [];
  async hasRunning() {
    return this.running;
  }
  async startRun(values: NewEvalRun, frozen: readonly FrozenCase[]) {
    this.started.push({ values, frozen });
    const run: EvalRunSummary = {
      id: `run-${this.started.length}`,
      agent_id: values.agentId,
      scope: values.scope,
      label: values.label,
      status: 'running',
      error: null,
      started_at: '2026-01-01T00:00:00.000Z',
      finished_at: null,
      provider: values.provider,
      model: values.model,
      agent_version: values.agentVersion,
      dataset_version: values.datasetVersion,
      case_count: frozen.length,
      metrics: null,
      cost_usd: null,
      duration_ms: null,
    };
    return { run };
  }
  async saveCaseResult(runId: string, position: number, result: CaseResultWrite) {
    this.results.push({ runId, position, result });
  }
  async finishRun(runId: string, values: RunFinish) {
    this.finished.push({ runId, values });
  }
  async getDetail() {
    return undefined;
  }
  async listRunsForAgent() {
    return [];
  }
  async listSince() {
    return [];
  }
  async doneSuiteSince() {
    return [];
  }
  async latestDoneSuite() {
    return [];
  }
  async recent() {
    return [];
  }
  async failInterrupted() {
    return 0;
  }
}

export function makeFinding(file: string, line: number, over: Partial<Finding> = {}): Finding {
  return {
    id: `${file}:${line}`,
    severity: 'WARNING',
    category: 'bug',
    title: 'Finding',
    file,
    start_line: line,
    end_line: line,
    rationale: 'because',
    confidence: 0.9,
    ...over,
  };
}

export interface FakeLlmOptions {
  /** Findings returned per call; default one inside the DIFF. */
  findings?: (call: number) => Finding[];
  /** Throws on these 1-based call numbers. */
  failOn?: (call: number) => boolean;
  /** Awaited before answering (to hold a run open). */
  gate?: Promise<void>;
}

/** A scripted LLM: answers every structured call with a canned review. */
export class FakeLlm implements LLMProvider {
  readonly id = 'openrouter' as const;
  requests: StructuredRequest<unknown>[] = [];
  constructor(private opts: FakeLlmOptions = {}) {}
  async listModels() {
    return [];
  }
  async complete(): Promise<never> {
    throw new Error('complete not used');
  }
  async embed(): Promise<number[][]> {
    return [];
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.requests.push(req as StructuredRequest<unknown>);
    const call = this.requests.length;
    if (this.opts.gate) await this.opts.gate;
    if (this.opts.failOn?.(call)) throw new Error(`llm failure ${call}`);
    const findings = this.opts.findings?.(call) ?? [makeFinding('src/a.ts', 11)];
    const review: Review = { verdict: 'comment', summary: 's', score: 80, findings };
    return {
      data: review as unknown as T,
      model: req.model,
      tokensIn: 10,
      tokensOut: 5,
      costUsd: 0.001,
      raw: '{}',
      attempts: 1,
    };
  }
}

export function makeDeps(over: {
  cases?: FakeCaseStore;
  runs?: FakeRunStore;
  agents?: Agent[];
  llm?: FakeLlm;
  findings?: FindingSource;
  pulls?: EvalPulls;
  skills?: EvalSkills;
} = {}) {
  const agents = over.agents ?? [makeAgent()];
  const agentPort: EvalAgents = {
    getById: async (_ws, id) => agents.find((a) => a.id === id),
    list: async () => agents,
  };
  const llm = over.llm ?? new FakeLlm();
  return {
    cases: over.cases ?? new FakeCaseStore(),
    runs: over.runs ?? new FakeRunStore(),
    findings: over.findings ?? { findingForEvalDraft: async () => undefined },
    pulls: over.pulls ?? { getById: async () => ({ title: 'T', body: null }), filesAndCommits: async () => ({ files: [] }) },
    agents: agentPort,
    skills: over.skills ?? { effectiveSkills: async () => [] },
    llm: async () => llm,
    clock: () => new Date('2026-01-01T00:00:00.000Z'),
    logger: silentLogger,
  };
}

export function triagedFinding(over: Partial<FindingRecord> = {}): FindingRecord {
  return {
    ...makeFinding('src/a.ts', 11),
    id: '11111111-1111-4111-8111-111111111111',
    review_id: 'rev-1',
    accepted_at: '2026-01-01T00:00:00Z',
    dismissed_at: null,
    ...over,
  };
}
