import { describe, it, expect } from 'vitest';
import { MockLLMProvider } from '../src/adapters/mocks.js';
import { EvalRunExecutor } from '../src/modules/eval/run-executor.js';
import { EvalService } from '../src/modules/eval/service.js';
import type { EvalRepository } from '../src/modules/eval/repository.js';
import type { NewRunRecord } from '../src/modules/eval/types.js';
import { DIFF, FakeStore, REVIEW } from './eval-fixtures.js';

const FIXED = new Date('2026-01-01T00:00:00Z');

/** In-memory stand-ins for the live rows a later edit would change. */
function liveFixture() {
  const caseRow = {
    id: 'c1',
    agentId: 'a1',
    name: 'case-1',
    status: 'confirmed',
    inputDiff: DIFF,
    inputFiles: ['src/config.ts'],
    prMeta: { title: 'Original title', description: 'Original description' },
    expectations: [{ kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11 }],
  };
  const agent = {
    id: 'a1',
    version: 4,
    provider: 'openai',
    model: 'gpt-4.1',
    strategy: 'single-pass',
    systemPrompt: 'FROZEN SYSTEM PROMPT',
  };
  const skill = { id: 's1', name: 'sk', description: 'sd', version: 2, body: 'FROZEN SKILL BODY', enabled: true };
  let recorded: NewRunRecord | undefined;
  const repo = {
    withTx: async <T>(fn: (tx: unknown) => Promise<T>) => fn({}),
    confirmedCases: async () => [caseRow],
    datasetVersion: async () => 7,
    // Persisting = a deep copy, like the jsonb column.
    insertRun: async (rec: NewRunRecord) => {
      recorded = JSON.parse(JSON.stringify(rec));
      return 'run-1';
    },
  } as unknown as EvalRepository;
  const agentsRepo = {
    getById: async () => agent,
    linkedSkills: async () => [{ skill, order: 0 }],
  } as never;
  return { caseRow, agent, skill, repo, agentsRepo, recorded: () => recorded! };
}

const noopExecutor = { execute: async () => {} } as unknown as EvalRunExecutor;

describe('frozen run snapshot (AC-22, AC-28)', () => {
  it('executes from the snapshot after the case, agent prompt and skill are edited', async () => {
    const live = liveFixture();
    const service = new EvalService(live.repo, live.agentsRepo, noopExecutor, () => FIXED);
    const res = await service.startRun('ws', 'a1', 1);
    // The run froze dataset version, agent version and the snapshot at start.
    expect(res).toEqual({ run_id: 'run-1', status: 'running' });
    expect(live.recorded().datasetVersion).toBe(7);
    expect(live.recorded().agentVersion).toBe(4);

    // After start: edit the case, the agent prompt and the skill body.
    live.caseRow.inputDiff = 'EDITED DIFF';
    live.caseRow.prMeta.description = 'EDITED DESCRIPTION';
    live.agent.systemPrompt = 'EDITED PROMPT';
    live.skill.body = 'EDITED BODY';

    const rec = live.recorded();
    const store = new FakeStore({
      id: 'run-1',
      status: 'running',
      provider: rec.provider,
      model: rec.model,
      strategy: rec.strategy,
      trials: rec.trials,
      snapshot: rec.snapshot,
    });
    const llm = new MockLLMProvider('openai', { structured: REVIEW });
    await new EvalRunExecutor(store, async () => llm, () => FIXED).execute('run-1');

    const sent = JSON.stringify((llm.calls[0]!.req as { messages: unknown }).messages);
    // The model saw the frozen prompt, skill, diff and description, none of the edits.
    expect(sent).toContain('FROZEN SYSTEM PROMPT');
    expect(sent).toContain('FROZEN SKILL BODY');
    expect(sent).toContain('stripeKey');
    expect(sent).toContain('Original description');
    expect(sent).not.toContain('EDITED');
  });

  it('skips disabled skills when freezing', async () => {
    const live = liveFixture();
    live.skill.enabled = false;
    await new EvalService(live.repo, live.agentsRepo, noopExecutor, () => FIXED).startRun('ws', 'a1', 1);
    // A disabled skill never reaches the prompt in product reviews, so it is not frozen either.
    expect(live.recorded().snapshot.skills).toEqual([]);
  });
});
