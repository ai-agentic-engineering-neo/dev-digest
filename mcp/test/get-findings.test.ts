import { afterEach, describe, expect, it } from 'vitest';
import { RUN_ID, envelope, finding, runResult, setup, type Harness } from './helpers/fake-api.js';

let h: Harness | undefined;
afterEach(async () => {
  await h?.close();
  h = undefined;
});

const RUN_PATH = `GET /runs/${RUN_ID}`;

function blockJson(text: string): { findings: Record<string, unknown>[] } {
  const m = /<devdigest-data kind="review" source="run:[^"]+">\n([\s\S]*?)\n<\/devdigest-data>/.exec(text);
  expect(m, 'review data block').not.toBeNull();
  return JSON.parse(m![1]!);
}

const mixed = () => [
  finding({ id: 's1', severity: 'SUGGESTION', title: 'S1', file: 'b.ts' }),
  finding({ id: 's2', severity: 'SUGGESTION', title: 'S2', file: 'a.ts' }),
  finding({ id: 'w1', severity: 'WARNING', title: 'W1', file: 'z.ts' }),
  finding({ id: 'w2', severity: 'WARNING', title: 'W2', file: 'a.ts' }),
  finding({ id: 'c1', severity: 'CRITICAL', title: 'C1', file: 'm.ts' }),
  finding({ id: 'd1', severity: 'CRITICAL', title: 'Dismissed', dismissed_at: '2026-12-02T10:00:00Z' }),
];

describe('get_findings', () => {
  it('filters by MINIMUM severity, sorts CRITICAL first, hides dismissed and reports counts', async () => {
    h = await setup({ routes: { [RUN_PATH]: { body: runResult({ findings: mixed(), prId: null }) } } });
    const r = await h.call('get_findings', { run_id: RUN_ID, severity: 'WARNING' });

    expect(r.isError).toBe(false);
    const titles = blockJson(r.text).findings.map((f) => f.title);
    expect(titles).toEqual(['C1', 'W2', 'W1']); // SUGGESTIONs and the dismissed CRITICAL are not shown
    expect(r.text).toContain('CRITICAL 1 / WARNING 2 / SUGGESTION 2');
    expect(r.text).toContain('1 dismissed hidden');
    expect(r.text).not.toContain('Dismissed');
  });

  it('honours limit and says how many were omitted', async () => {
    h = await setup({ routes: { [RUN_PATH]: { body: runResult({ findings: mixed() }) } } });
    const r = await h.call('get_findings', { run_id: RUN_ID, limit: 2 });

    expect(blockJson(r.text).findings.map((f) => f.title)).toEqual(['C1', 'W2']);
    expect(r.text).toMatch(/3 more — call get_findings/);
  });

  it('detailed format adds rationale/suggestion (clipped) and is capped at 15 findings', async () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      finding({
        id: `f-${i}`,
        title: `T${i}`,
        start_line: i + 1,
        rationale: 'R'.repeat(2_000),
        suggestion: 'S'.repeat(1_000),
      }),
    );
    h = await setup({ routes: { [RUN_PATH]: { body: runResult({ findings: many }) } } });
    const r = await h.call('get_findings', { run_id: RUN_ID, limit: 25, response_format: 'detailed' });

    const shown = blockJson(r.text).findings;
    expect(shown).toHaveLength(15);
    expect(Object.keys(shown[0]!)).toEqual(
      expect.arrayContaining(['category', 'end_line', 'confidence', 'rationale', 'suggestion']),
    );
    expect((shown[0]!.rationale as string).length).toBeLessThanOrEqual(800);
    expect((shown[0]!.suggestion as string).length).toBeLessThanOrEqual(400);
    expect(r.text).toContain('capped at 15');
    expect(r.text).toMatch(/5 more/);

    const concise = await h.call('get_findings', { run_id: RUN_ID, limit: 25 });
    expect(blockJson(concise.text).findings).toHaveLength(20);
    expect(Object.keys(blockJson(concise.text).findings[0]!)).not.toContain('rationale');
  });

  it('a running run reports status and when to retry, without findings', async () => {
    h = await setup({ routes: { [RUN_PATH]: { body: runResult({ status: 'running' }) } } });
    const r = await h.call('get_findings', { run_id: RUN_ID });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/status: running/);
    expect(r.text).toContain('get_findings again');
    expect(r.text).not.toContain('<devdigest-data');
  });

  it('a failed run is an error naming the reason', async () => {
    h = await setup({ routes: { [RUN_PATH]: { body: runResult({ status: 'failed', error: 'model overloaded' }) } } });
    const r = await h.call('get_findings', { run_id: RUN_ID });
    expect(r.isError).toBe(true);
    expect(r.text).toContain('model overloaded');
  });

  it('unknown run (404) → use the run_id from run_agent_on_pr', async () => {
    h = await setup({ routes: { [RUN_PATH]: envelope(404, 'not_found', 'Run not found') } });
    const r = await h.call('get_findings', { run_id: RUN_ID });
    expect(r.isError).toBe(true);
    expect(r.text).toContain(RUN_ID);
    expect(r.text).toContain('run_agent_on_pr');
  });

  it('a malformed run_id never reaches the API', async () => {
    h = await setup({ routes: {} });
    const r = await h.call('get_findings', { run_id: 'not-a-uuid' });
    expect(r.isError).toBe(true);
    expect(h.calls).toHaveLength(0);
  });
});
