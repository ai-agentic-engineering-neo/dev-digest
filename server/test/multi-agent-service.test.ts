import { describe, it, expect } from 'vitest';
import type { Agent, ReviewRecord, RunSummary } from '@devdigest/shared';
import { MultiAgentService } from '../src/modules/multi-agent/service.js';
import type { MultiRunStore, StoredLink, StoredMultiRun } from '../src/modules/multi-agent/ports.js';
import { NotFoundError } from '../src/platform/errors.js';

const agent = (id: string, over: Partial<Agent> = {}): Agent => ({
  id,
  name: `Agent ${id}`,
  description: '',
  provider: 'openai',
  model: 'gpt-4.1',
  system_prompt: 'x',
  enabled: true,
  version: 1,
  strategy: 'single-pass',
  ci_fail_on: 'critical',
  repo_intel: false,
  skill_count: 0,
  ...over,
});

const run = (id: string, agentId: string, over: Partial<RunSummary> = {}): RunSummary =>
  ({
    run_id: id,
    agent_id: agentId,
    agent_name: `Agent ${agentId}`,
    provider: 'openai',
    model: 'gpt-4.1',
    status: 'done',
    error: null,
    duration_ms: 1000,
    tokens_in: 1,
    tokens_out: 1,
    cost_usd: 0.05,
    findings_count: 0,
    grounding: null,
    ran_at: null,
    score: 80,
    blockers: 0,
    ...over,
  }) as RunSummary;

const review = (runId: string, over: Partial<ReviewRecord> = {}): ReviewRecord =>
  ({
    id: `rev-${runId}`,
    pr_id: 'pr-1',
    agent_id: null,
    run_id: runId,
    kind: 'review',
    verdict: 'comment',
    summary: `summary ${runId}`,
    score: 80,
    model: 'gpt-4.1',
    created_at: '2026-01-01T00:00:00Z',
    findings: [],
    ...over,
  }) as ReviewRecord;

function setup(opts: { agents: Agent[]; runs?: RunSummary[]; reviews?: ReviewRecord[] }) {
  const stored: StoredMultiRun[] = [];
  const started: string[][] = [];
  let created = 0;
  const store: MultiRunStore = {
    create: async (input) => {
      created++;
      stored.push({ id: 'mr-1', prId: input.prId, ranAt: '2026-01-01T00:00:00Z', links: input.links });
      return { id: 'mr-1', ranAt: '2026-01-01T00:00:00Z' };
    },
    getById: async (_ws, id) => stored.find((s) => s.id === id),
    latestForPull: async () => stored[stored.length - 1],
  };
  const service = new MultiAgentService({
    store,
    startRuns: async (_ws, _pr, agents) => {
      started.push(agents.map((a) => a.id));
      return { runs: agents.map((a, i) => ({ run_id: `run-${a.id}`, agent_id: a.id, agent_name: `${a.name}-${i}` })) };
    },
    runs: { listRunsForPull: async () => opts.runs ?? [], reviewsForPull: async () => opts.reviews ?? [] },
    estimates: {
      estimateRunsForAgent: async () => ({ thisPr: null, recent: [] }),
      latestReviewSummaries: async () => [],
    },
    agents: { list: async () => opts.agents },
    pulls: { getById: async (_ws, id) => (id === 'pr-1' ? { id, number: 7, title: 'Add config' } : undefined) },
  });
  return { service, stored, started, createdCount: () => created };
}

const link = (agentId: string, position: number, name = `Agent ${agentId}`): StoredLink => ({
  runId: `run-${agentId}`,
  agentId,
  agentName: name,
  position,
});

describe('MultiAgentService.launch', () => {
  it('duplicate ids start one run', async () => {
    const { service, started } = setup({ agents: [agent('a'), agent('b')] });
    const res = await service.launch('ws', 'pr-1', ['a', 'b', 'a']);
    expect(started).toEqual([['a', 'b']]);
    expect(res.runs).toHaveLength(2);
  });

  it('a disabled agent gets a run', async () => {
    const { service, started } = setup({ agents: [agent('a', { enabled: false })] });
    await service.launch('ws', 'pr-1', ['a']);
    expect(started).toEqual([['a']]);
  });

  it('an unknown agent is NotFound and nothing is started or stored', async () => {
    const { service, started, createdCount } = setup({ agents: [agent('a')] });
    await expect(service.launch('ws', 'pr-1', ['a', 'zzz'])).rejects.toBeInstanceOf(NotFoundError);
    expect(started).toHaveLength(0);
    expect(createdCount()).toBe(0);
  });

  it('stores the links in request order with the run target name', async () => {
    const { service, stored } = setup({ agents: [agent('a'), agent('b')] });
    await service.launch('ws', 'pr-1', ['b', 'a']);
    expect(stored[0]!.links.map((l) => [l.agentId, l.position, l.agentName])).toEqual([
      ['b', 0, 'Agent b-0'],
      ['a', 1, 'Agent a-1'],
    ]);
  });
});

describe('MultiAgentService.read', () => {
  it('columns follow the stored order with totals', async () => {
    const h = setup({
      agents: [],
      runs: [
        run('run-a', 'a', { duration_ms: 8200, cost_usd: 0.06 }),
        run('run-b', 'b', { status: 'failed', error: 'Missing API key', duration_ms: 7400, cost_usd: null }),
        run('run-c', 'c', { duration_ms: 3000, cost_usd: 0.05 }),
      ],
      reviews: [review('run-a'), review('run-c')],
    });
    h.stored.push({ id: 'mr-1', prId: 'pr-1', ranAt: 'x', links: [link('c', 0), link('a', 1), link('b', 2)] });
    const out = await h.service.read('ws', 'mr-1');
    expect(out.columns.map((c) => [c.agent_id, c.status])).toEqual([
      ['c', 'done'],
      ['a', 'done'],
      ['b', 'failed'],
    ]);
    expect(out.columns[2]!.error).toBe('Missing API key');
    expect(out.total_cost_usd).toBe(0.11);
    expect(out.total_duration_ms).toBe(8200);
    expect(out).toMatchObject({ pr_number: 7, pr_title: 'Add config', agent_count: 3 });
  });

  it('a deleted run is a deleted column with its stored agent name', async () => {
    const h = setup({ agents: [] });
    h.stored.push({ id: 'mr-1', prId: 'pr-1', ranAt: 'x', links: [link('a', 0, 'Old name')] });
    const col = (await h.service.read('ws', 'mr-1')).columns[0]!;
    expect(col).toMatchObject({ status: 'deleted', agent_name: 'Old name', findings: [], score: null });
  });

  it('a done run whose review was deleted is a deleted column', async () => {
    const h = setup({ agents: [], runs: [run('run-a', 'a')] });
    h.stored.push({ id: 'mr-1', prId: 'pr-1', ranAt: 'x', links: [link('a', 0)] });
    const out = await h.service.read('ws', 'mr-1');
    expect(out.columns[0]!.status).toBe('deleted');
    expect(out.total_cost_usd).toBeNull();
  });

  it('computes location groups from the stored findings', async () => {
    const f = (id: string, sev: 'WARNING' | 'CRITICAL') => ({
      id,
      review_id: 'r',
      severity: sev,
      category: 'bug',
      title: `finding ${id}`,
      file: 'a.ts',
      start_line: 10,
      end_line: 12,
      rationale: 'why',
      suggestion: null,
      confidence: 0.5,
      kind: 'finding',
      trifecta_components: null,
      accepted_at: null,
      dismissed_at: null,
    });
    const h = setup({
      agents: [],
      runs: [run('run-a', 'a'), run('run-b', 'b')],
      reviews: [
        review('run-a', { findings: [f('f1', 'WARNING')] as never }),
        review('run-b', { findings: [f('f2', 'CRITICAL')] as never }),
      ],
    });
    h.stored.push({ id: 'mr-1', prId: 'pr-1', ranAt: 'x', links: [link('a', 0), link('b', 1)] });
    const { groups } = await h.service.read('ws', 'mr-1');
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ conflict: true, severity: 'CRITICAL' });
    expect(groups[0]!.takes.map((t) => t.kind)).toEqual(['flagged', 'flagged']);
  });

  it('an unknown multi-run is NotFound; latest without any is NotFound', async () => {
    const h = setup({ agents: [] });
    await expect(h.service.read('ws', 'nope')).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.service.readLatest('ws', 'pr-1')).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.service.readLatest('ws', 'pr-x')).rejects.toBeInstanceOf(NotFoundError);
  });
});
