import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze, appendLedger, ledgerRow, parseLog, peakConcurrency, render } from './retro.mjs';

const at = (minute) => `2026-12-06T10:${String(minute).padStart(2, '0')}:00.000Z`;
const usage = (input, read, output) => ({ input_tokens: input, cache_read_input_tokens: read, cache_creation_input_tokens: 0, output_tokens: output });
const assistant = (id, minute, u, content = []) => ({ type: 'assistant', timestamp: at(minute), message: { id, model: 'model-a', usage: u, content } });
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });
const toolResult = (id, minute, content, toolUseResult) => ({
  type: 'user',
  timestamp: at(minute),
  toolUseResult,
  message: { content: [{ type: 'tool_result', tool_use_id: id, content }] },
});

/** A session with a main log and two subagents that overlap in time; one is nested. */
function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-'));
  const session = path.join(dir, 'sess.jsonl');
  const write = (file, lines) => fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
  write(session, [
    assistant('m1', 0, usage(10, 100, 5), [toolUse('t1', 'Agent', { description: 'build server', subagent_type: 'implementer' })]),
    // the same message again, as logged once per content block: must not be counted twice
    assistant('m1', 0, usage(10, 100, 5), [toolUse('t2', 'Agent', { description: 'verify', subagent_type: 'plan-verifier' })]),
    toolResult('t1', 1, 'launched', { isAsync: true, agentId: 'aaa' }),
    toolResult('t2', 1, 'launched', { isAsync: true, agentId: 'bbb' }),
    assistant('m2', 9, usage(1, 200, 7)),
    { type: 'cost-state', totalCostUSD: 3, modelUsage: { 'model-a': { costUSD: 3, outputTokens: 132 } } },
  ]);
  const sub = path.join(dir, 'sess', 'subagents');
  fs.mkdirSync(sub, { recursive: true });
  const agent = (id, meta, lines) => {
    write(path.join(sub, `agent-${id}.jsonl`), lines);
    fs.writeFileSync(path.join(sub, `agent-${id}.meta.json`), JSON.stringify(meta));
  };
  const big = 'x'.repeat(9000);
  agent('aaa', { agentType: 'implementer', description: 'build server', spawnDepth: 1 }, [
    assistant('a1', 2, usage(5, 1000, 50), [toolUse('r1', 'Read', { file_path: '/repo/AGENTS.md' }), toolUse('b1', 'Bash', { command: 'pnpm test' })]),
    toolResult('r1', 3, big),
    toolResult('b1', 3, 'ok'),
    assistant('a2', 6, usage(5, 2000, 50)),
  ]);
  agent('bbb', { agentType: 'plan-verifier', description: 'verify', spawnDepth: 2 }, [
    assistant('b1', 4, usage(5, 500, 20), [toolUse('r2', 'Read', { file_path: '/repo/AGENTS.md' }), toolUse('b2', 'Bash', { command: 'pnpm  test' })]),
    toolResult('r2', 5, big),
    assistant('b2', 8, usage(0, 0, 0)),
  ]);
  return { session, dir };
}

test('usage is counted once per message id, and tool calls once per block', () => {
  const { session } = fixture();
  const lines = fs.readFileSync(session, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const main = parseLog(lines);
  assert.equal(main.apiCalls, 2);
  assert.deepEqual([main.usage.input, main.usage.cacheRead, main.usage.output], [11, 300, 12]);
  assert.equal(main.toolCalls, 2);
  assert.equal(main.spawned.length, 2);
});

test('shallow misses subagent spend; deep reads nested subagent logs from disk', () => {
  const { session } = fixture();
  const shallow = analyze({ sessionFile: session, deep: false, cwd: '/repo' });
  const deep = analyze({ sessionFile: session, deep: true, cwd: '/repo' });

  assert.equal(shallow.totals.output, 12);
  assert.equal(shallow.shallow.withoutTotals, 2);
  assert.match(render(shallow), /none for 2/);

  assert.equal(deep.totals.output, 12 + 100 + 20);
  assert.equal(deep.totals.cacheRead, 300 + 3000 + 500);
  assert.equal(deep.totals.toolCalls, 6);
  assert.equal(deep.concurrency.subagents, 2);
  assert.equal(deep.concurrency.maxDepth, 2);
  assert.equal(deep.concurrency.peak, 2);
  assert.equal(deep.coverage, 100);
  assert.equal(deep.durationMs, 9 * 60_000);
});

test('the recorded session cost is split between agents and adds up', () => {
  const { session } = fixture();
  const deep = analyze({ sessionFile: session, deep: true, cwd: '/repo' });
  assert.equal(deep.cost.totalUSD, 3);
  const sum = deep.agents.reduce((s, a) => s + a.costUSD, 0);
  assert.ok(Math.abs(sum - 3) < 1e-9);
  const windowed = analyze({ sessionFile: session, deep: true, cwd: '/repo', since: at(2) });
  assert.equal(windowed.cost.totalUSD, null, 'no cost is guessed for a window');
});

test('findings name duplicated reads, repeated commands and heavy results', () => {
  const { session } = fixture();
  const f = analyze({ sessionFile: session, deep: true, cwd: '/repo' }).findings;
  assert.deepEqual(f.duplicateReads, [], 'two agents is below the threshold of three');
  assert.deepEqual(f.repeatedCommands, [{ command: 'pnpm test', runs: 2, agents: 2 }]);
  assert.equal(f.heavyResults.length, 2);
  assert.equal(f.heavyResults[0].target, 'AGENTS.md');
  assert.equal(f.roles[0].role, 'implementer');
});

test('peak concurrency counts overlapping intervals only', () => {
  assert.equal(peakConcurrency([{ start: 0, end: 10 }, { start: 5, end: 15 }, { start: 20, end: 30 }]), 2);
  assert.equal(peakConcurrency([]), 0);
});

test('the ledger is created with its header and rows are appended', () => {
  const { session, dir } = fixture();
  const report = analyze({ sessionFile: session, deep: true, cwd: '/repo' });
  const file = path.join(dir, 'docs', 'retros', 'ledger.md');
  appendLedger(file, ledgerRow(report, 'project-context-folder', '1) a | b; 2) c; 3) d'));
  appendLedger(file, ledgerRow(report, 'second', 'x'));
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^# Workflow retro ledger/);
  assert.equal(text.split('\n').filter((l) => l.startsWith('| 2026-12-06 |')).length, 2);
  assert.match(text, /project-context-folder \| `sess` \| 4\.0k \| 3\.8k \(99%\) \| \$3\.00 \| 9m00s \| 2 \(2\) \| 1\) a \\\| b; 2\) c; 3\) d \|/);
});
