import type {
  Agent,
  BlastRadius,
  ConventionCandidate,
  FindingRecord,
  PrMeta,
  Repo,
  ReviewRecord,
  RunSummary,
} from '@devdigest/shared';

export interface FakeRequest {
  method: string;
  path: string;
  params: Record<string, string>;
  body: unknown;
}
export interface FakeResponse {
  status?: number;
  body: unknown;
}
export type FakeHandler = (req: FakeRequest) => FakeResponse;

/**
 * A `fetch` stand-in keyed by `"GET /repos/:id/pulls"`-style route strings.
 * Records every call in `calls`. Unhandled routes answer 500 with an ApiErrorBody.
 */
export function fakeFetch(routes: Record<string, FakeHandler>) {
  const calls: FakeRequest[] = [];
  const compiled = Object.entries(routes).map(([key, handler]) => {
    const [method, pattern] = key.split(' ') as [string, string];
    const names: string[] = [];
    const regex = new RegExp(
      '^' + pattern.replace(/:(\w+)/g, (_, n: string) => (names.push(n), '([^/]+)')) + '$',
    );
    return { method, regex, names, handler };
  });

  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    for (const r of compiled) {
      const m = r.method === method ? r.regex.exec(url.pathname) : null;
      if (!m) continue;
      const params = Object.fromEntries(r.names.map((n, i) => [n, decodeURIComponent(m[i + 1]!)]));
      const req = { method, path: url.pathname, params, body };
      calls.push(req);
      const res = r.handler(req);
      return json(res.status ?? 200, res.body);
    }
    calls.push({ method, path: url.pathname, params: {}, body });
    return json(500, { error: { code: 'unhandled', message: `${method} ${url.pathname}` } });
  };
  return { fetch: fetch as typeof globalThis.fetch, calls };
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

export function agent(over: Partial<Agent> = {}): Agent {
  return {
    id: uuid(),
    name: 'General Reviewer',
    description: 'Reviews everything.',
    provider: 'openrouter',
    model: 'test-model',
    system_prompt: 'SECRET PROMPT',
    output_schema: null,
    enabled: true,
    version: 1,
    strategy: 'single-pass',
    ci_fail_on: 'critical',
    repo_intel: true,
    skill_count: 0,
    ...over,
  };
}

export function repo(over: Partial<Repo> = {}): Repo {
  return {
    id: uuid(),
    workspace_id: 'ws',
    owner: 'acme',
    name: 'api',
    full_name: 'acme/api',
    default_branch: 'main',
    clone_path: null,
    last_polled_at: null,
    created_by: null,
    ...over,
  };
}

export function pr(over: Partial<PrMeta> = {}): PrMeta {
  return {
    id: uuid(),
    number: 3,
    title: 'Add payments',
    author: 'dev',
    branch: 'feat',
    base: 'main',
    head_sha: 'abc',
    additions: 1,
    deletions: 0,
    files_count: 1,
    status: 'open',
    ...over,
  };
}

export function run(over: Partial<RunSummary> = {}): RunSummary {
  return {
    run_id: uuid(),
    agent_id: null,
    agent_name: null,
    provider: null,
    model: null,
    status: 'running',
    error: null,
    duration_ms: null,
    tokens_in: null,
    tokens_out: null,
    cost_usd: null,
    findings_count: null,
    grounding: null,
    ran_at: null,
    score: null,
    blockers: null,
    ...over,
  };
}

export function finding(over: Partial<FindingRecord> = {}): FindingRecord {
  return {
    id: uuid(),
    severity: 'WARNING',
    category: 'bug',
    title: 'A finding',
    file: 'src/a.ts',
    start_line: 1,
    end_line: 1,
    rationale: 'Because.',
    suggestion: null,
    confidence: 0.9,
    review_id: 'r',
    accepted_at: null,
    dismissed_at: null,
    ...over,
  };
}

export function review(over: Partial<ReviewRecord> = {}): ReviewRecord {
  return {
    id: uuid(),
    pr_id: 'pr',
    agent_id: null,
    run_id: uuid(),
    agent_name: null,
    kind: 'review',
    verdict: 'comment',
    summary: null,
    score: 80,
    model: null,
    grounding: null,
    created_at: '2026-12-05T10:00:00.000Z',
    findings: [],
    ...over,
  };
}

export function convention(over: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id: uuid(),
    category: 'naming',
    rule: 'Use camelCase.',
    evidence_path: 'src/a.ts',
    evidence_snippet: 'const fooBar = 1;',
    evidence_start_line: 1,
    evidence_end_line: 1,
    confidence: 0.8,
    status: 'accepted',
    accepted: true,
    ...over,
  };
}

export function blast(over: Partial<BlastRadius> = {}): BlastRadius {
  return {
    changed_symbols: [{ name: 'charge', file: 'src/pay.ts', kind: 'function' }],
    downstream: [
      {
        symbol: 'charge',
        callers: [{ name: 'checkout', file: 'src/routes/checkout.ts', line: 12 }],
        endpoints_affected: ['POST /checkout'],
        crons_affected: [],
      },
    ],
    summary: '1 symbols · 1 callers · 1 endpoints · 0 crons',
    ...over,
  };
}
