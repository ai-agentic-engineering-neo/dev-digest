import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { DevDigestApi } from '../src/api.js';
import { createServer } from '../src/server.js';
import { jsonResponse, makeFetchDouble } from './fetch-double.js';

const RUN_ID = '11111111-1111-4111-8111-111111111111';

const agents = [
  { id: 'a1', name: 'General Reviewer', description: 'd', provider: 'openai', model: 'm', enabled: true, ci_fail_on: 'critical', system_prompt: 'HIDDEN-PROMPT' },
  { id: 'a2', name: 'Security Reviewer', description: 'd', provider: 'openai', model: 'm', enabled: true, ci_fail_on: 'warning', system_prompt: 'HIDDEN-PROMPT' },
];
const finding = (severity: string, confidence: number) => ({
  id: 'f', severity, category: 'security', title: `${severity} issue`, file: 'src/a.ts',
  start_line: 3, end_line: 4, rationale: 'because', suggestion: 'fix it', confidence,
});
const doneRun = {
  run_id: RUN_ID, agent_id: 'a2', agent_name: 'Security Reviewer', provider: 'openai', model: 'm',
  status: 'done', error: null, blockers: 1,
};
const review = {
  id: 'rev1', pr_id: 'p3', agent_id: 'a2', run_id: RUN_ID, agent_name: 'Security Reviewer', kind: 'review',
  verdict: 'request_changes', summary: 'Needs work', score: 35, created_at: '2026-01-01T00:00:00Z',
  findings: [finding('WARNING', 0.7), finding('CRITICAL', 0.9)],
};

function baseRoutes(extra: Record<string, unknown> = {}) {
  return {
    'GET /agents': agents,
    'GET /repos': [{ id: 'r1', full_name: 'acme/api' }],
    'GET /repos/r1/pulls': [{ id: 'p3', number: 3 }, { id: 'p1', number: 1 }],
    'GET /pulls/p3': { id: 'p3' },
    'GET /pulls/p3/reviews': [review],
    'GET /pulls/p3/runs': [doneRun],
    'POST /pulls/p3/review': { pr_id: 'p3', runs: [{ run_id: RUN_ID, agent_id: 'a2', agent_name: 'Security Reviewer' }], reviews: [] },
    ...extra,
  };
}

async function connectWith(api: DevDigestApi) {
  let t = 0;
  const server = createServer({
    api,
    wait: { intervalMs: 4000, now: () => t, sleep: async (ms) => void (t += ms) },
  });
  const client = new Client({ name: 'test', version: '0' });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  return client;
}

async function connect(routes: Record<string, unknown>) {
  const d = makeFetchDouble(routes);
  const client = await connectWith(new DevDigestApi({ baseUrl: 'http://localhost:3001', fetch: d.fetch }));
  return { client, d };
}

const text = (r: { content?: unknown }) => ((r.content as { text: string }[])[0] as { text: string }).text;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;

describe('tools/list contract', () => {
  it('lists exactly the five tools with the right annotations', async () => {
    const { client } = await connect(baseRoutes());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      ['get_blast_radius', 'get_conventions', 'get_findings', 'list_agents', 'run_agent_on_pr'],
    );
    expect(tools.some((t) => t.name === 'list_prs' || t.name === 'list_repos')).toBe(false);
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint).toBe(t.name !== 'run_agent_on_pr');
      expect(t.description).toBeTruthy();
    }
    const run = tools.find((t) => t.name === 'run_agent_on_pr');
    expect(run?.annotations).toMatchObject({ readOnlyHint: false, openWorldHint: true });
    expect(tools.find((t) => t.name === 'list_agents')?.outputSchema).toBeDefined();
    expect(tools.find((t) => t.name === 'get_findings')?.outputSchema).toBeDefined();
    expect(tools.find((t) => t.name === 'get_blast_radius')?.outputSchema).toBeDefined();
  });

  it('exposes server name, version and two-sentence instructions', async () => {
    const { client } = await connect(baseRoutes());
    expect(client.getServerVersion()?.name).toBe('devdigest-mcp');
    expect(client.getServerVersion()?.version).toBeTruthy();
    const ins = client.getInstructions() ?? '';
    expect(ins.length).toBeGreaterThan(0);
    expect(ins.split(/(?<=\.)\s+/)).toHaveLength(2);
  });
});

describe('list_agents', () => {
  it('returns structuredContent equal to the JSON text, without the system prompt', async () => {
    const { client } = await connect(baseRoutes());
    const r = await client.callTool({ name: 'list_agents', arguments: {} });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(text(r))).toEqual(r.structuredContent);
    expect(text(r)).not.toContain('HIDDEN-PROMPT');
    expect((r.structuredContent as Any).agents[1].blocking_severity).toBe('warning');
  });

  it('returns an isError text with the start command when the API is down', async () => {
    const client = await connectWith(
      new DevDigestApi({
        baseUrl: 'http://localhost:3001',
        fetch: async () => {
          throw new TypeError('fetch failed');
        },
      }),
    );
    const r = await client.callTool({ name: 'list_agents', arguments: {} });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('./scripts/dev.sh');
  });
});

describe('run_agent_on_pr and get_findings', () => {
  const args = { repo: 'acme/api', pr: 3, agent: 'security reviewer' };

  it('done path returns verdict and findings, and starts the run once', async () => {
    const { client, d } = await connect(baseRoutes());
    const r = await client.callTool({ name: 'run_agent_on_pr', arguments: args });
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as Any;
    expect(s).toMatchObject({ status: 'done', run_id: RUN_ID, agent: 'Security Reviewer' });
    expect(s.verdict).toEqual({ decision: 'request_changes', score: 35, blockers: 1, summary: 'Needs work' });
    expect(s.findings.map((x: Any) => x.severity)).toEqual(['CRITICAL', 'WARNING']);
    expect(s.findings[0]).not.toHaveProperty('suggestion');
    expect(JSON.parse(text(r))).toEqual(s);
    expect(d.count('POST', '/pulls/p3/review')).toBe(1);
    expect(d.calls.find((c) => c.method === 'POST')?.body).toEqual({ agentId: 'a2' });
    expect(d.count('GET', '/pulls/p3')).toBe(1);
  });

  it('keeps going when the best-effort PR fetch fails', async () => {
    const { client } = await connect(
      baseRoutes({ 'GET /pulls/p3': () => new Response('{}', { status: 500 }) }),
    );
    const r = await client.callTool({ name: 'run_agent_on_pr', arguments: args });
    expect(r.isError).toBeFalsy();
  });

  it('timeout path returns running with run_id and a get_findings hint, and never cancels', async () => {
    const { client, d } = await connect(
      baseRoutes({ 'GET /pulls/p3/runs': [{ ...doneRun, status: 'running', blockers: null }] }),
    );
    const r = await client.callTool({ name: 'run_agent_on_pr', arguments: { ...args, wait_seconds: 5 } });
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as Any;
    expect(s).toMatchObject({ status: 'running', run_id: RUN_ID, verdict: null, findings: [] });
    expect(s.next_step).toContain(`get_findings with run_id=${RUN_ID}`);
    expect(d.calls.some((c) => c.path.includes('cancel'))).toBe(false);
  });

  it('a failed run is an error with the run id and the model key hint', async () => {
    const { client } = await connect(
      baseRoutes({ 'GET /pulls/p3/runs': [{ ...doneRun, status: 'failed', error: 'no key' }] }),
    );
    const r = await client.callTool({ name: 'run_agent_on_pr', arguments: args });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain(RUN_ID);
    expect(text(r)).toContain('Check the model key for openai in DevDigest Settings');
  });

  it('a 429 from the API gives the rate-limit text', async () => {
    const { client } = await connect(
      baseRoutes({
        'POST /pulls/p3/review': () =>
          new Response(JSON.stringify({ error: { code: 'rate_limited', message: 'x' } }), { status: 429 }),
      }),
    );
    const r = await client.callTool({ name: 'run_agent_on_pr', arguments: args });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('10 review runs per minute');
  });

  it('get_findings by run_id returns the same RunResult as run_agent_on_pr', async () => {
    const { client } = await connect(baseRoutes());
    const a = await client.callTool({ name: 'run_agent_on_pr', arguments: args });
    const b = await client.callTool({ name: 'get_findings', arguments: { repo: 'acme/api', pr: 3, run_id: RUN_ID } });
    expect(b.structuredContent).toEqual(a.structuredContent);
  });

  it("get_findings by agent reads that agent's latest review, with severity_min and limit", async () => {
    const { client } = await connect(baseRoutes());
    const r = await client.callTool({
      name: 'get_findings',
      arguments: { repo: 'acme/api', pr: 3, agent: 'Security Reviewer', severity_min: 'CRITICAL', limit: 1 },
    });
    const s = r.structuredContent as Any;
    expect(s.findings).toHaveLength(1);
    expect(s.total_findings).toBe(2);
    expect(s.counts).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 0 });
  });

  it('get_findings by agent keeps the newer running run in next_step even when truncated', async () => {
    const NEWER = '22222222-2222-4222-8222-222222222222';
    const { client } = await connect(
      baseRoutes({ 'GET /pulls/p3/runs': [{ ...doneRun, run_id: NEWER, status: 'running' }, doneRun] }),
    );
    const r = await client.callTool({
      name: 'get_findings',
      arguments: { repo: 'acme/api', pr: 3, agent: 'Security Reviewer', limit: 1 },
    });
    const s = r.structuredContent as Any;
    expect(s.truncated).toBe(true);
    expect(s.next_step).toContain('severity_min');
    expect(s.next_step).toContain(`run_id=${NEWER}`);
  });

  it('get_findings with a running run is not an error', async () => {
    const { client } = await connect(baseRoutes({ 'GET /pulls/p3/runs': [{ ...doneRun, status: 'running' }] }));
    const r = await client.callTool({ name: 'get_findings', arguments: { repo: 'acme/api', pr: 3, run_id: RUN_ID } });
    expect(r.isError).toBeFalsy();
    expect((r.structuredContent as Any).status).toBe('running');
  });

  it('get_findings needs agent or run_id', async () => {
    const { client } = await connect(baseRoutes());
    const r = await client.callTool({ name: 'get_findings', arguments: { repo: 'acme/api', pr: 3 } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('Pass agent');
  });

  it('get_findings with a foreign run_id lists recent runs', async () => {
    const { client } = await connect(baseRoutes());
    const r = await client.callTool({
      name: 'get_findings',
      arguments: { repo: 'acme/api', pr: 3, run_id: '22222222-2222-4222-8222-222222222222' },
    });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain(`Recent runs: ${RUN_ID} · Security Reviewer · done`);
  });

  it('get_findings for an agent without a review says to start one', async () => {
    const { client } = await connect(baseRoutes());
    const r = await client.callTool({ name: 'get_findings', arguments: { repo: 'acme/api', pr: 3, agent: 'General Reviewer' } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('No finished review by General Reviewer on acme/api#3 yet. Start one with run_agent_on_pr.');
  });

  it('an unknown agent lists the available names', async () => {
    const { client } = await connect(baseRoutes());
    const r = await client.callTool({ name: 'run_agent_on_pr', arguments: { ...args, agent: 'Nope' } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('Available: General Reviewer, Security Reviewer');
  });

  it('an unknown PR lists known numbers, and no run is started', async () => {
    const { client, d } = await connect(baseRoutes());
    const r = await client.callTool({ name: 'run_agent_on_pr', arguments: { ...args, pr: 99999 } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('Known PRs: #3, #1');
    expect(d.count('POST', '/pulls/p3/review')).toBe(0);
  });

  it('an unknown repo lists imported repos', async () => {
    const { client } = await connect(baseRoutes());
    const r = await client.callTool({ name: 'get_findings', arguments: { repo: 'x/y', pr: 3, agent: 'a1' } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('Imported: acme/api');
  });
});

describe('get_conventions', () => {
  const item = (status: string, rule: string) => ({
    id: rule, rule, category: 'style', evidence_path: 'src/x.ts', evidence_snippet: 'code',
    start_line: 1, end_line: 5, evidence_sha: null, confidence: 0.8, status, accepted: status === 'accepted',
  });
  const scan = { sample_count: 3, scanned_at: '2026-01-01' };

  it('returns accepted rules only, with path and lines as evidence', async () => {
    const { client } = await connect(
      baseRoutes({
        'GET /repos/r1/conventions': { items: [item('accepted', 'A'), item('pending', 'P'), item('rejected', 'R')], scan },
      }),
    );
    const r = await client.callTool({ name: 'get_conventions', arguments: { repo: 'acme/api' } });
    const s = r.structuredContent as Any;
    expect(s.conventions).toEqual([
      { rule: 'A', category: 'style', status: 'accepted', path: 'src/x.ts', start_line: 1, end_line: 5, confidence: 0.8 },
    ]);
    expect(s.counts).toEqual({ accepted: 1, pending: 1, rejected: 1 });
    const withPending = await client.callTool({ name: 'get_conventions', arguments: { repo: 'acme/api', include_pending: true } });
    expect((withPending.structuredContent as Any).conventions.map((c: Any) => c.rule)).toEqual(['A', 'P']);
  });

  it('with no accepted rules returns a next_step instead of an error', async () => {
    const { client } = await connect(baseRoutes({ 'GET /repos/r1/conventions': { items: [item('pending', 'P')], scan } }));
    const r = await client.callTool({ name: 'get_conventions', arguments: { repo: 'acme/api' } });
    expect(r.isError).toBeFalsy();
    expect((r.structuredContent as Any).next_step).toContain('1 candidates are pending');
  });

  it('with no scan says to run Scan', async () => {
    const { client } = await connect(baseRoutes({ 'GET /repos/r1/conventions': { items: [], scan: null } }));
    const r = await client.callTool({ name: 'get_conventions', arguments: { repo: 'acme/api' } });
    expect((r.structuredContent as Any).next_step).toContain('run Scan');
  });
});

describe('get_blast_radius', () => {
  const blast = {
    changed_symbols: [{ name: 'helper', file: 'src/helpers.ts', kind: 'function' }],
    downstream: [
      {
        symbol: 'helper',
        callers: [
          { name: 'runA', file: 'src/a.ts', line: 12 },
          { name: 'runB', file: 'src/b.ts', line: 20 },
        ],
        endpoints_affected: ['GET /x'],
        crons_affected: ['nightly'],
      },
    ],
    summary: '1 changed symbol · 2 callers · 1 endpoint · 1 cron',
    degraded: false,
    indexed_sha: 'abc',
  };
  const args = { repo: 'acme/api', pr: 3 };

  it('returns the route body as structuredContent, opening the PR before reading the blast', async () => {
    const { client, d } = await connect(baseRoutes({ 'GET /pulls/p3/blast': blast }));
    const r = await client.callTool({ name: 'get_blast_radius', arguments: args });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(text(r))).toEqual(r.structuredContent);
    expect(r.structuredContent).toMatchObject({
      repo: 'acme/api',
      pr: 3,
      summary: blast.summary,
      degraded: false,
      reason: null,
      indexed_sha: 'abc',
      downstream: blast.downstream,
      changed_symbols: blast.changed_symbols,
      truncated: false,
      next_step: null,
    });
    const paths = d.calls.map((c) => c.path);
    expect(paths.indexOf('/pulls/p3')).toBeGreaterThan(-1);
    expect(paths.indexOf('/pulls/p3')).toBeLessThan(paths.indexOf('/pulls/p3/blast'));
  });

  it('still reads the blast when opening the PR fails', async () => {
    const { client } = await connect(
      baseRoutes({ 'GET /pulls/p3': jsonResponse({ error: { code: 'x', message: 'boom' } }, 500), 'GET /pulls/p3/blast': blast }),
    );
    const r = await client.callTool({ name: 'get_blast_radius', arguments: args });
    expect(r.isError).toBeFalsy();
  });

  it('passes degraded and reason through and adds a next_step', async () => {
    const { client } = await connect(
      baseRoutes({ 'GET /pulls/p3/blast': { ...blast, degraded: true, reason: 'index_partial' } }),
    );
    const r = await client.callTool({ name: 'get_blast_radius', arguments: args });
    const out = r.structuredContent as Any;
    expect(out.degraded).toBe(true);
    expect(out.reason).toBe('index_partial');
    expect(out.next_step).toContain('The code index is index_partial: callers may be missing.');
  });

  it('cuts changed_symbols at the limit and says so, leaving downstream as it came', async () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ name: `s${i}`, file: 'src/h.ts', kind: 'function' }));
    const { client } = await connect(baseRoutes({ 'GET /pulls/p3/blast': { ...blast, changed_symbols: many } }));
    const out = (await client.callTool({ name: 'get_blast_radius', arguments: args })).structuredContent as Any;
    expect(out.changed_symbols).toHaveLength(50);
    expect(out.truncated).toBe(true);
    expect(out.downstream).toEqual(blast.downstream);
  });

  it('gives the known PR numbers for an unknown PR', async () => {
    const { client } = await connect(baseRoutes());
    const r = await client.callTool({ name: 'get_blast_radius', arguments: { repo: 'acme/api', pr: 42 } });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('Known PRs: #3, #1');
  });

  it('answers a 404 from the route with a hint to check the number', async () => {
    const { client } = await connect(
      baseRoutes({
        'GET /pulls/p3/blast': jsonResponse({ error: { code: 'not_found', message: 'Pull request not found' } }, 404),
      }),
    );
    const r = await client.callTool({ name: 'get_blast_radius', arguments: args });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('PR #3 is no longer in DevDigest for acme/api');
    expect(text(r)).toContain('gh pr list');
  });
});
