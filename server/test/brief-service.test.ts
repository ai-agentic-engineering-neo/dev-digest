/**
 * M5 PR Brief — service with hand-written in-memory ports (server AC-2, AC-3, AC-5 to AC-11,
 * AC-16 to AC-18, AC-22, AC-24 to AC-27, AC-31, AC-35 to AC-38, AC-40, AC-41).
 * TDD: fails until S2 (errors) and S5 (`modules/brief/service.ts`, `ports.ts`) exist.
 *
 * Assumed constructor: `new BriefService({ pulls, intent, blast, reviews, attachments, docs, store,
 * tokens, llm, model, clock })` — the names of the container wiring in S6 — and
 * `generate(ws, prId, log?)` taking `{ info, warn }`.
 */
import { describe, it, expect } from 'vitest';
import {
  type BlastRadius,
  type LLMProvider,
  type PrBrief,
  type PrFile,
  type PrIntentRecord,
  type ReviewRecord,
  type StructuredRequest,
  type StructuredResult,
} from '@devdigest/shared';
import { TiktokenTokenizer } from '../src/adapters/tokenizer/index.js';
import { resolveFeatureModel } from '../src/modules/settings/feature-models.js';
import { BriefService } from '../src/modules/brief/service.js';
import { promptTokens } from '../src/modules/brief/domain.js';
import { NotConfiguredError, NotFoundError, UpstreamError } from '../src/platform/errors.js';
import { StructuredOutputError } from '../src/platform/structured.js';

const tokenizer = new TiktokenTokenizer();
const count = (t: string) => tokenizer.count(t);

const WS = 'ws1';
const PR = 'pr1';
const SENTINEL_HUNK = 'SENTINEL_HUNK_BODY';

// ---------- fakes ----------

type Gen = {
  summary: string;
  risks: { kind: string; title: string; explanation: string; severity: 'high' | 'medium' | 'low'; file_refs: string[] }[];
  review_focus: { file: string; line: number; reason: string }[];
};

const GOOD_GEN: Gen = {
  summary: 'Adds partial refunds.',
  risks: [{ kind: 'security', title: 'Over-refund', explanation: 'No cap.', severity: 'high', file_refs: ['src/a.ts:12'] }],
  review_focus: [{ file: 'src/a.ts', line: 13, reason: 'Starts here' }],
};

class FakeLlm implements LLMProvider {
  readonly id = 'openai' as const;
  calls: StructuredRequest<unknown>[] = [];
  impl: (req: StructuredRequest<unknown>) => Promise<StructuredResult<unknown>> = async (req) => ({
    data: GOOD_GEN,
    model: req.model,
    tokensIn: 11,
    tokensOut: 7,
    costUsd: 0.002,
    raw: '{}',
    attempts: 1,
  });
  async listModels() {
    return [];
  }
  async complete(): Promise<never> {
    throw new Error('complete must not be called');
  }
  async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls.push(req as StructuredRequest<unknown>);
    return (await this.impl(req as StructuredRequest<unknown>)) as StructuredResult<T>;
  }
  async embed(): Promise<number[][]> {
    throw new Error('embed must not be called');
  }
  get messages() {
    return this.calls[0]!.messages;
  }
  get prompt() {
    return this.messages.map((m) => m.content).join('\n');
  }
}

class MemoryStore {
  rows = new Map<string, PrBrief>();
  saves = 0;
  async get(prId: string) {
    return this.rows.get(prId);
  }
  async save(prId: string, brief: PrBrief) {
    this.saves++;
    this.rows.set(prId, brief);
  }
}

function stored(over: Partial<PrBrief> = {}): PrBrief {
  return {
    summary: 'Old summary',
    risks: [],
    review_focus: [],
    head_sha: 'sha-b',
    generated_at: '2026-12-01T00:00:00.000Z',
    provider: 'openai',
    model: 'gpt-4.1',
    missing: [],
    trimmed: [],
    ...over,
  };
}

function intentRecord(over: Partial<PrIntentRecord> = {}): PrIntentRecord {
  return {
    pr_id: PR,
    intent: 'Refund part of an order.',
    in_scope: [],
    out_of_scope: [],
    status: 'ready',
    change_type: 'feature',
    confidence: 'explicit',
    sources: [],
    input_hash: 'h',
    head_sha: 'sha-b',
    provider: 'openai',
    model: 'gpt-4.1',
    tokens_in: 1,
    tokens_out: 1,
    cost_usd: null,
    total_cost_usd: 0,
    error: null,
    risk_areas: [],
    created_at: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

const issue = (label: string) => ({ kind: 'issue' as const, label, url: null, ref: null, fetched: false, chars: 0, note: null });

function blastOf(over: Partial<BlastRadius> = {}): BlastRadius {
  return { changed_symbols: [], downstream: [], summary: 'summary', degraded: true, reason: 'no_data', ...over };
}

function review(id: string, agent: string, created: string, findings: { title: string; severity: 'CRITICAL' | 'WARNING' | 'SUGGESTION'; file?: string; line?: number }[]): ReviewRecord {
  return {
    id,
    pr_id: PR,
    agent_id: agent,
    run_id: null,
    agent_name: agent,
    kind: 'review',
    verdict: 'comment',
    summary: null,
    score: null,
    model: 'm',
    grounding: null,
    created_at: created,
    findings: findings.map((f, i) => ({
      id: `${id}-${i}`,
      severity: f.severity,
      category: 'bug' as const,
      title: f.title,
      file: f.file ?? 'src/a.ts',
      start_line: f.line ?? 12,
      end_line: f.line ?? 12,
      rationale: 'r',
      confidence: 0.9,
      review_id: id,
      accepted_at: null,
      dismissed_at: null,
    })),
  };
}

const PATCH = `@@ -10,4 +12,7 @@\n context\n+${SENTINEL_HUNK}\n-removed`;
const FILE_A: PrFile = { path: 'src/a.ts', additions: 7, deletions: 2, patch: PATCH };

interface Setup {
  title?: string;
  body?: string | null;
  headSha?: string;
  files?: PrFile[];
  intent?: PrIntentRecord | undefined;
  blast?: BlastRadius | (() => Promise<BlastRadius>);
  reviews?: ReviewRecord[];
  attachments?: { agentId: string; path: string }[];
  cloned?: boolean;
  docContents?: Record<string, string>;
  feature?: { provider: 'openai' | 'anthropic'; model: string };
  llmResolver?: (p: string) => Promise<LLMProvider>;
  initial?: PrBrief;
  unknownPr?: boolean;
}

function setup(s: Setup = {}) {
  const llm = new FakeLlm();
  const store = new MemoryStore();
  if (s.initial) store.rows.set(PR, s.initial);
  const resolved: string[] = [];
  const readPaths: string[][] = [];
  const logs = { info: [] as [Record<string, unknown>, string][], warn: [] as [Record<string, unknown>, string][] };
  const log = {
    info: (o: Record<string, unknown>, m: string) => void logs.info.push([o, m]),
    warn: (o: Record<string, unknown>, m: string) => void logs.warn.push([o, m]),
  };
  const settings = {
    get: async () => ({ feature_models: s.feature ? { risk_brief: s.feature } : {} }),
  };
  const svc = new BriefService({
    pulls: {
      getById: async () =>
        s.unknownPr
          ? undefined
          : { id: PR, repoId: 'repo1', title: s.title ?? 'Add refunds', body: s.body === undefined ? 'Body text' : s.body, headSha: s.headSha ?? 'sha-b' },
      filesAndCommits: async () => ({ files: s.files ?? [FILE_A], commits: [] }),
    },
    intent: async () => s.intent,
    blast: async () => (typeof s.blast === 'function' ? s.blast() : (s.blast ?? blastOf())),
    reviews: { reviewsForPull: async () => s.reviews ?? [] },
    attachments: { enabledContextAttachments: async () => s.attachments ?? [] },
    docs: {
      readForRun: async (_ws: string, _repo: string, paths: readonly string[]) => {
        readPaths.push([...paths]);
        return {
          cloned: s.cloned ?? true,
          commit: 'c',
          docs: paths.map((p) => ({ path: p, content: s.docContents?.[p] ?? null })),
        };
      },
    },
    store,
    tokens: tokenizer,
    llm: async (p: string) => {
      resolved.push(p);
      return s.llmResolver ? s.llmResolver(p) : llm;
    },
    model: (ws: string) => resolveFeatureModel(settings as never, ws, 'risk_brief'),
    clock: () => new Date('2026-12-06T10:00:00.000Z'),
  } as never);
  return { svc, llm, store, logs, log, resolved, readPaths };
}

const words = (n: number, tag = 'w') => Array.from({ length: n }, (_, i) => `${tag}${i}`).join(' ');

// ---------- read and cache ----------

describe('BriefService.get', () => {
  it('server AC-2: a stored brief for the same head SHA is returned with no model call and nothing else read', async () => {
    const { svc, llm } = setup({ initial: stored() });
    const res = await svc.get(WS, PR);
    expect(res).toEqual({ brief: stored(), stale: false });
    expect(llm.calls).toHaveLength(0);
  });

  it('server AC-2: no stored brief answers { brief: null, stale: false }', async () => {
    const { svc } = setup();
    expect(await svc.get(WS, PR)).toEqual({ brief: null, stale: false });
  });

  it('server AC-3: a stored head SHA a against a PR head b gives stale: true, 0 model calls, no regeneration', async () => {
    const { svc, llm, store } = setup({ initial: stored({ head_sha: 'sha-a' }), headSha: 'sha-b' });
    const res = await svc.get(WS, PR);
    expect(res.stale).toBe(true);
    expect(res.brief?.head_sha).toBe('sha-a');
    expect(llm.calls).toHaveLength(0);
    expect(store.saves).toBe(0);
  });

  it('server AC-4: an unknown PR is a NotFoundError on get and generate', async () => {
    const { svc } = setup({ unknownPr: true });
    await expect(svc.get(WS, PR)).rejects.toBeInstanceOf(NotFoundError);
    await expect(svc.generate(WS, PR)).rejects.toBeInstanceOf(NotFoundError);
  });
});

// ---------- generate ----------

describe('BriefService.generate', () => {
  it('server AC-5: one completeStructured invocation stores the validated result, replacing the previous brief', async () => {
    const { svc, llm, store } = setup({ initial: stored({ head_sha: 'sha-old' }) });
    const res = await svc.generate(WS, PR);
    expect(llm.calls).toHaveLength(1);
    expect(llm.calls[0]!.schemaName).toBe('PrBriefGeneration');
    expect(res.stale).toBe(false);
    expect(res.brief?.summary).toBe('Adds partial refunds.');
    expect(store.saves).toBe(1);
    expect(store.rows.get(PR)).toEqual(res.brief);
    expect(store.rows.get(PR)?.head_sha).toBe('sha-b');
  });

  it('server AC-6: the request has maxRetries 0 and the log line says calls 1, attempts 1', async () => {
    const { svc, llm, logs, log } = setup();
    await svc.generate(WS, PR, log);
    expect(llm.calls[0]!.maxRetries).toBe(0);
    const [obj] = logs.info.find(([, m]) => m === 'brief: generated')!;
    expect(obj).toMatchObject({ calls: 1, attempts: 1 });
  });

  it('server AC-7: the provider and model come from the workspace risk_brief setting, else openai / gpt-4.1', async () => {
    const custom = setup({ feature: { provider: 'anthropic', model: 'claude-test' } });
    await custom.svc.generate(WS, PR);
    expect(custom.resolved).toEqual(['anthropic']);
    expect(custom.llm.calls[0]!.model).toBe('claude-test');

    const def = setup();
    await def.svc.generate(WS, PR);
    expect(def.resolved).toEqual(['openai']);
    expect(def.llm.calls[0]!.model).toBe('gpt-4.1');
  });

  it('server AC-8: the stored brief has the contract keys only (no intent, blast or history)', async () => {
    const { svc, store } = setup({ intent: intentRecord() });
    await svc.generate(WS, PR);
    expect(Object.keys(store.rows.get(PR)!).sort()).toEqual(
      ['generated_at', 'head_sha', 'missing', 'model', 'provider', 'review_focus', 'risks', 'summary', 'trimmed'].sort(),
    );
    expect(store.rows.get(PR)!.generated_at).toBe('2026-12-06T10:00:00.000Z');
  });

  it('server AC-9: a second POST while one is in flight shares the single invocation and its result', async () => {
    const { svc, llm } = setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const original = llm.impl;
    llm.impl = async (req) => {
      await gate;
      return original(req);
    };
    const first = svc.generate(WS, PR);
    const second = svc.generate(WS, PR);
    await new Promise((r) => setTimeout(r, 20));
    release();
    const [a, b] = await Promise.all([first, second]);
    expect(llm.calls).toHaveLength(1);
    expect(b).toEqual(a);
    // the in-flight entry is released: a later call is a new invocation
    await svc.generate(WS, PR);
    expect(llm.calls).toHaveLength(2);
  });

  it('server AC-10: no stored changed files is a 422 no_changed_files with no model call', async () => {
    const { svc, llm } = setup({ files: [] });
    await expect(svc.generate(WS, PR)).rejects.toMatchObject({ code: 'no_changed_files', statusCode: 422 });
    expect(llm.calls).toHaveLength(0);
  });

  it('server AC-11: a real patch gives the ranges 12-18 in the captured messages and never the hunk body line', async () => {
    const { svc, llm } = setup();
    await svc.generate(WS, PR);
    expect(llm.prompt).toContain('12-18');
    expect(llm.prompt).not.toContain(SENTINEL_HUNK);
  });

  it('server AC-16: an issue source label reaches the prompt', async () => {
    const { svc, llm } = setup({ intent: intentRecord({ sources: [issue('#12 Fix login')] }) });
    await svc.generate(WS, PR);
    expect(llm.prompt).toContain('#12 Fix login');
  });

  it('server AC-17: only each agent\'s latest review reaches the prompt, most severe first', async () => {
    const reviews = [
      review('r3', 'agent-b', '2026-12-03', [{ title: 'Z_SUGGESTION_B', severity: 'SUGGESTION', line: 13 }]),
      review('r2', 'agent-a', '2026-12-02', [{ title: 'Y_CRITICAL_A_NEW', severity: 'CRITICAL', line: 14 }]),
      review('r1', 'agent-a', '2026-12-01', [{ title: 'X_OLD_A', severity: 'WARNING', line: 15 }]),
    ];
    const { svc, llm } = setup({ reviews });
    await svc.generate(WS, PR);
    expect(llm.prompt).toContain('Y_CRITICAL_A_NEW');
    expect(llm.prompt).toContain('Z_SUGGESTION_B');
    expect(llm.prompt).not.toContain('X_OLD_A');
    expect(llm.prompt.indexOf('Y_CRITICAL_A_NEW')).toBeLessThan(llm.prompt.indexOf('Z_SUGGESTION_B'));
  });

  it('server AC-18: reads direct attachments in rank order, skips the unreadable one, keeps 3; skill-only documents never appear', async () => {
    const at = (agentId: string, path: string) => ({ agentId, path });
    const attachments = [
      at('a1', 'docs/z.md'), at('a2', 'docs/z.md'), at('a3', 'docs/z.md'), // 3
      at('a1', 'docs/y.md'), at('a2', 'docs/y.md'), // 2, unreadable
      at('a1', 'docs/c.md'), at('a2', 'docs/a.md'), at('a3', 'docs/b.md'), // 1 each
    ];
    const docContents = {
      'docs/z.md': 'SPEC_Z_TEXT',
      'docs/a.md': 'SPEC_A_TEXT',
      'docs/b.md': 'SPEC_B_TEXT',
      'docs/c.md': 'SPEC_C_TEXT',
      'docs/skill-only.md': 'SKILL_ONLY_TEXT', // not returned by the attachment port
    };
    const { svc, llm, readPaths } = setup({ attachments, docContents });
    const res = await svc.generate(WS, PR);
    const p = llm.prompt;
    expect(p).toContain('SPEC_Z_TEXT');
    expect(p).toContain('SPEC_A_TEXT');
    expect(p).toContain('SPEC_B_TEXT');
    expect(p).not.toContain('SPEC_C_TEXT');
    expect(p).not.toContain('SKILL_ONLY_TEXT');
    expect(p.indexOf('SPEC_Z_TEXT')).toBeLessThan(p.indexOf('SPEC_A_TEXT'));
    expect(p.indexOf('SPEC_A_TEXT')).toBeLessThan(p.indexOf('SPEC_B_TEXT'));
    expect(readPaths.flat()).not.toContain('docs/skill-only.md');
    expect(res.brief?.missing ?? []).not.toContain('specs:none_attached');
  });

  it('server AC-18: every attached document unreadable lists specs:none_attached', async () => {
    const { svc } = setup({
      attachments: [
        { agentId: 'a1', path: 'docs/x.md' },
        { agentId: 'a1', path: 'docs/y.md' },
      ],
      docContents: {},
    });
    const res = await svc.generate(WS, PR);
    expect(res.brief?.missing).toContain('specs:none_attached');
  });

  it('server AC-22: oversized specs and callers store trimmed equal to [specs, blast_callers]', async () => {
    const docContents = Object.fromEntries([1, 2, 3].map((n) => [`docs/s${n}.md`, words(3000, `s${n}_`)]));
    const { svc, llm } = setup({
      attachments: [1, 2, 3].map((n) => ({ agentId: 'a1', path: `docs/s${n}.md` })),
      docContents,
      blast: blastOf({
        degraded: undefined,
        reason: undefined,
        changed_symbols: [{ name: 'refund', file: 'src/a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'refund',
            callers: Array.from({ length: 600 }, (_, i) => ({ name: `caller_${i}`, file: `src/c${i}.ts`, line: i + 1 })),
            endpoints_affected: [],
            crons_affected: [],
          },
        ],
      }),
    });
    const res = await svc.generate(WS, PR);
    expect(res.brief?.trimmed).toEqual(['specs', 'blast_callers']);
    expect(promptTokens(llm.messages, count)).toBeLessThanOrEqual(8000);
  });

  it('server AC-24: no intent and a failed intent are listed as intent:not_computed / intent:failed', async () => {
    const none = await setup({ intent: undefined }).svc.generate(WS, PR);
    expect(none.brief?.missing).toContain('intent:not_computed');
    const failed = await setup({ intent: intentRecord({ status: 'failed' }) }).svc.generate(WS, PR);
    expect(failed.brief?.missing).toContain('intent:failed');
    const ready = await setup({ intent: intentRecord() }).svc.generate(WS, PR);
    expect(ready.brief?.missing.filter((m) => m.startsWith('intent:'))).toEqual([]);
  });

  it('server AC-25: a degraded blast and a caller limit are listed; a throwing blast port still stores a brief', async () => {
    const degraded = await setup({ blast: blastOf({ degraded: true, reason: 'index_failed' }) }).svc.generate(WS, PR);
    expect(degraded.brief?.missing).toContain('blast:index_failed');
    const limited = await setup({
      blast: blastOf({ degraded: undefined, reason: undefined, changed_symbols: [{ name: 's', file: 'src/a.ts', kind: 'function' }], caller_limit: 50 }),
    }).svc.generate(WS, PR);
    expect(limited.brief?.missing).toContain('blast:caller_limit');
    const thrown = await setup({
      blast: async () => {
        throw new Error('index down');
      },
    }).svc.generate(WS, PR);
    expect(thrown.brief?.missing).toContain('blast:no_data');
  });

  it('server AC-26: empty attachments list specs:none_attached, a repo without a clone lists specs:no_clone', async () => {
    const none = await setup({ attachments: [] }).svc.generate(WS, PR);
    expect(none.brief?.missing).toContain('specs:none_attached');
    const noClone = await setup({ attachments: [{ agentId: 'a1', path: 'docs/x.md' }], cloned: false }).svc.generate(WS, PR);
    expect(noClone.brief?.missing).toContain('specs:no_clone');
  });

  it('server AC-27: a risk citing a file outside the PR and blast map is dropped before storing; AC-31 a focus line outside the hunks too', async () => {
    const { svc, llm, store } = setup();
    llm.impl = async (req) => ({
      data: {
        summary: 's',
        risks: [
          { kind: 'security', title: 'ghost only', explanation: 'e', severity: 'high', file_refs: ['src/ghost.ts'] },
          { kind: 'security', title: 'real', explanation: 'e', severity: 'high', file_refs: ['src/ghost.ts', 'src/a.ts:12'] },
        ],
        review_focus: [
          { file: 'src/a.ts', line: 99, reason: 'outside' },
          { file: 'src/a.ts', line: 18, reason: 'inside' },
        ],
      },
      model: req.model,
      tokensIn: 1,
      tokensOut: 1,
      costUsd: null,
      raw: '{}',
      attempts: 1,
    });
    await svc.generate(WS, PR);
    const brief = store.rows.get(PR)!;
    expect(brief.risks.map((r) => r.title)).toEqual(['real']);
    expect(brief.risks[0]!.file_refs).toEqual(['src/a.ts:12']);
    expect(brief.review_focus.map((f) => f.reason)).toEqual(['inside']);
  });
});

// ---------- failures ----------

describe('BriefService failures', () => {
  it('server AC-35: a provider without a key is a 409 not_configured naming the Risk Brief model in Settings, with no call', async () => {
    const { svc, llm, store } = setup({
      llmResolver: async () => {
        throw new NotConfiguredError('no key');
      },
    });
    const err = await svc.generate(WS, PR).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotConfiguredError);
    expect(err).toMatchObject({ code: 'not_configured', statusCode: 409 });
    expect((err as Error).message).toMatch(/Risk Brief/);
    expect((err as Error).message).toMatch(/Settings/);
    expect((err as Error).message).toMatch(/Models/);
    expect(llm.calls).toHaveLength(0);
    expect(store.saves).toBe(0);
  });

  const failures: [string, () => Error][] = [
    ['the provider throws', () => new Error('provider down')],
    ['the call aborts on its timeout signal', () => new DOMException('The operation was aborted due to timeout', 'TimeoutError')],
    ['the output fails the schema', () => new StructuredOutputError('bad output', { tokensIn: 1, tokensOut: 1, costUsd: null }, '{}', 1)],
  ];
  it.each(failures)('server AC-36: when %s the answer is 502 brief_failed and the stored brief is unchanged', async (_name, make) => {
    const previous = stored({ head_sha: 'sha-b', summary: 'Previous brief' });
    const { svc, llm, store, logs, log } = setup({ initial: previous });
    llm.impl = async () => {
      throw make();
    };
    const err = await svc.generate(WS, PR, log).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UpstreamError);
    expect(err).toMatchObject({ code: 'brief_failed', statusCode: 502 });
    expect(llm.calls).toHaveLength(1);
    const req = llm.calls[0]!;
    expect(req.maxRetries).toBe(0);
    expect(req.timeoutMs).toBe(60000);
    expect(req.signal).toBeInstanceOf(AbortSignal);
    expect(store.saves).toBe(0);
    expect(await svc.get(WS, PR)).toEqual({ brief: previous, stale: false });
    expect(logs.info.filter(([, m]) => m === 'brief: generated')).toHaveLength(0);
  });
});

// ---------- logging ----------

describe('BriefService logging', () => {
  it('server AC-37: one "brief: generated" line carries every key', async () => {
    const { svc, llm, logs, log } = setup({ intent: undefined });
    await svc.generate(WS, PR, log);
    const lines = logs.info.filter(([, m]) => m === 'brief: generated');
    expect(lines).toHaveLength(1);
    const [obj] = lines[0]!;
    for (const key of [
      'prId', 'provider', 'model', 'calls', 'attempts', 'inputTokens', 'tokensIn', 'tokensOut', 'costUsd',
      'risksKept', 'risksDropped', 'focusKept', 'focusDropped', 'missing', 'trimmed',
    ]) {
      expect(obj, key).toHaveProperty(key);
    }
    expect(obj).toMatchObject({
      prId: PR, provider: 'openai', model: 'gpt-4.1', calls: 1, attempts: 1,
      tokensIn: 11, tokensOut: 7, costUsd: 0.002, risksKept: 1, risksDropped: 0, focusKept: 1, focusDropped: 0,
    });
    expect(obj.inputTokens).toBe(promptTokens(llm.messages, count));
    expect(obj.missing).toContain('intent:not_computed');
  });

  it('server AC-38: no PR, issue, spec or finding text reaches any logged object, on success or failure', async () => {
    const LEAK = 'SENTINEL_LOG_LEAK';
    const make = () =>
      setup({
        title: `${LEAK} title`,
        body: `${LEAK} body`,
        intent: intentRecord({ intent: `${LEAK} intent`, sources: [issue(`${LEAK} issue`)] }),
        reviews: [review('r1', 'agent-a', '2026-12-01', [{ title: `${LEAK} finding`, severity: 'WARNING' }])],
        attachments: [{ agentId: 'a1', path: 'docs/s.md' }],
        docContents: { 'docs/s.md': `${LEAK} spec` },
      });
    const ok = make();
    await ok.svc.generate(WS, PR, ok.log);
    expect(ok.llm.prompt).toContain(LEAK); // the text is in the prompt, so its absence from logs is meaningful
    expect(JSON.stringify([...ok.logs.info, ...ok.logs.warn])).not.toContain(LEAK);

    const bad = make();
    bad.llm.impl = async () => {
      throw new Error(`${LEAK} echoed by the provider`);
    };
    await bad.svc.generate(WS, PR, bad.log).catch(() => undefined);
    expect(bad.logs.warn.length).toBeGreaterThan(0);
    expect(JSON.stringify([...bad.logs.info, ...bad.logs.warn])).not.toContain(LEAK);
  });
});

// ---------- budget through the service ----------

describe('BriefService budget', () => {
  it('server AC-40: an oversized input still succeeds with one call and a prompt of at most 8,000 tokens', async () => {
    const hunks = Array.from({ length: 50 }, (_, i) => `@@ -${i * 10 + 1},3 +${i * 10 + 1},3 @@\n body ${i}`).join('\n');
    const files: PrFile[] = Array.from({ length: 300 }, (_, i) => ({
      path: `src/big${String(i).padStart(3, '0')}.ts`,
      additions: 100 + (i % 7),
      deletions: 1,
      patch: hunks,
    }));
    const { svc, llm } = setup({
      files,
      body: words(3000, 'd'),
      blast: blastOf({
        degraded: undefined,
        reason: undefined,
        changed_symbols: Array.from({ length: 600 }, (_, i) => ({ name: `sym${i}`, file: `src/big${String(i % 300).padStart(3, '0')}.ts`, kind: 'function' })),
        downstream: [],
      }),
    });
    const res = await svc.generate(WS, PR);
    expect(res.brief).not.toBeNull();
    expect(llm.calls).toHaveLength(1);
    expect(promptTokens(llm.messages, count)).toBeLessThanOrEqual(8000);
    expect(res.brief!.trimmed).toContain('files');
  });

  it('server AC-41: the service caps a 20,000-char title and counts with its tokenizer', async () => {
    const { svc, llm } = setup({ title: 'A'.repeat(20_000) });
    await svc.generate(WS, PR);
    const runs = (llm.prompt.match(/A{20,}/g) ?? []).map((m) => m.length);
    expect(runs).toEqual([300]);
    expect(promptTokens(llm.messages, count)).toBeLessThanOrEqual(8000);
  });
});
