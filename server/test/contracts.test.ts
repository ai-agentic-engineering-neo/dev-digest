import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  IntentClassification,
  PrIntentRecord,
  PrIntentResponse,
  DeriveIntentInput,
  ModelInfo,
  FEATURE_MODELS,
  BlastRadius,
  Risks,
  PrHistory,
  SmartDiff,
  SmartDiffRole,
  Conformance,
  Onboarding,
  EvalRun,
  MemoryItem,
  RunTrace,
  RunStats,
  Settings,
  Repo,
  PrDetail,
  PrMeta,
  PullRef,
  ReviewRunTarget,
  ReviewRunResponse,
} from '@devdigest/shared';

/**
 * Contract tests — parse/round-trip the fixtures from data.jsx/data2.jsx
 * so feature agents can rely on the schemas matching the prototype data.
 */
describe('AI contracts parse fixtures', () => {
  it('Review + Finding (data.jsx VERDICT/FINDINGS)', () => {
    const review = Review.parse({
      verdict: 'request_changes',
      summary: 'Two blockers before merge.',
      score: 61,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key in commit',
          file: 'src/config.ts',
          start_line: 12,
          end_line: 12,
          rationale: 'Line 12 contains a literal `sk_live_` Stripe key.',
          suggestion: 'Move to env and rotate.',
          confidence: 0.98,
          kind: 'secret_leak',
        },
      ],
    });
    expect(review.findings).toHaveLength(1);
    expect(review.score).toBe(61);
  });

  it('lethal-trifecta Finding variant', () => {
    const f = Finding.parse({
      id: 'f2',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Lethal trifecta',
      file: 'src/api/public/webhooks.ts',
      start_line: 61,
      end_line: 74,
      rationale: 'all three legs present',
      confidence: 0.79,
      kind: 'lethal_trifecta',
      trifecta_components: ['private_data_access', 'untrusted_input', 'exfil_path'],
      evidence: [{ component: 'untrusted_input', file: 'src/api/public/webhooks.ts', line: 61 }],
    });
    expect(f.trifecta_components).toContain('exfil_path');
  });

  it('Intent / BlastRadius / Risks / PrHistory', () => {
    expect(() =>
      Intent.parse({
        summary: 'x',
        in_scope: ['a'],
        out_of_scope: ['b'],
        confidence: 'medium',
        sources: [{ kind: 'description', ref: 'PR #482', status: 'fetched', chars: 120 }],
        missing_context: [],
      }),
    ).not.toThrow();
    expect(() =>
      BlastRadius.parse({
        changed_symbols: [{ name: 'rateLimit', file: 'a.ts', kind: 'function' }],
        downstream: [
          {
            symbol: 'rateLimit',
            callers: [{ name: 'publicRouter', file: 'b.ts', line: 23 }],
            endpoints_affected: ['GET /x'],
            crons_affected: ['c'],
          },
        ],
        summary: 's',
      }),
    ).not.toThrow();
    expect(() =>
      Risks.parse({
        risks: [{ kind: 'security', title: 't', explanation: 'e', severity: 'high', file_refs: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      PrHistory.parse({
        history: [
          {
            pr_number: 401,
            title: 't',
            merged_at: '2026-03-18',
            author: 'a',
            files_overlap: [],
            notes: 'n',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('SmartDiff (data.jsx DIFF)', () => {
    const d = SmartDiff.parse({
      groups: [
        {
          role: 'core',
          files: [{ path: 'a.ts', additions: 84, deletions: 0, finding_lines: [28, 52] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
  });

  it('SmartDiffRole accepts tests and docs (M4)', () => {
    expect(SmartDiffRole.options).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    const d = SmartDiff.parse({
      groups: [
        { role: 'tests', files: [{ path: 'a.test.ts', additions: 1, deletions: 0, finding_lines: [] }] },
        { role: 'docs', files: [{ path: 'README.md', additions: 2, deletions: 1, finding_lines: [] }] },
      ],
      split_suggestion: { too_big: false, total_lines: 4, proposed_splits: [] },
    });
    expect(d.groups.map((g) => g.role)).toEqual(['tests', 'docs']);
    expect(SmartDiffRole.safeParse('generated').success).toBe(false);
  });

  it('Conformance / Onboarding / EvalRun / MemoryItem', () => {
    expect(() =>
      Conformance.parse({
        spec_id: 's1',
        spec_title: 'Spec',
        items: [{ requirement: 'r', status: 'implemented' }],
        completeness_pct: 80,
      }),
    ).not.toThrow();
    expect(() =>
      Onboarding.parse({
        sections: [{ kind: 'architecture', title: 'T', body: 'b', links: [] }],
      }),
    ).not.toThrow();
    expect(() =>
      EvalRun.parse({
        recall: 0.82,
        precision: 0.91,
        citation_accuracy: 0.95,
        traces_passed: 17,
        traces_total: 20,
        duration_ms: 12000,
        cost_usd: 0.23,
        per_trace: [{ name: 't01', pass: true, expected: 'x', actual: 'x' }],
      }),
    ).not.toThrow();
    expect(() =>
      MemoryItem.parse({
        content: 'c',
        scope: 'team',
        kind: 'decision',
        confidence: 0.92,
        sources: [{ pr: 401, context: 'ctx' }],
      }),
    ).not.toThrow();
  });

  it('RunTrace (data2.jsx TRACE single-document)', () => {
    const trace = RunTrace.parse({
      config: { agent: 'Security Reviewer', version: 'v7', model: 'gpt-4.1', pr: 482, source: 'local' },
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, cost_usd: 0.06, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
    expect(trace.stats.cost_usd).toBe(0.06);
  });

  it('Finding.scope is optional, nullable and only in/out', () => {
    const base = {
      id: 'f3',
      severity: 'WARNING',
      category: 'bug',
      title: 't',
      file: 'a.ts',
      start_line: 1,
      end_line: 1,
      rationale: 'r',
      confidence: 0.5,
    };
    expect(Finding.parse(base).scope).toBeUndefined();
    expect(Finding.parse({ ...base, scope: null }).scope).toBeNull();
    expect(Finding.parse({ ...base, scope: 'out' }).scope).toBe('out');
    expect(() => Finding.parse({ ...base, scope: 'maybe' })).toThrow();
  });

  it('RunTrace.intent is optional (pre-M3 traces) and parses the scope-filter record', () => {
    const base = {
      config: { agent: 'a', model: 'm' },
      stats: { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [],
      raw_output: '{}',
      memory_pulled: [],
      specs_read: [],
      log: [],
    };
    expect(RunTrace.parse(base).intent).toBeUndefined();
    const withIntent = RunTrace.parse({
      ...base,
      prompt_assembly: { system: 's', user: 'u', intent: '## Derived intent' },
      intent: {
        derived_at: '2026-11-30T10:00:00.000Z',
        head_sha: 'abc1234',
        model: 'google/gemini-2.5-flash-lite',
        confidence: 'high',
        stale: false,
        reused: true,
        call: null,
        scope_filter: {
          applied: true,
          dropped: [{ title: 'nit', file: 'a.ts', line: 3, severity: 'SUGGESTION' }],
          collapsed: [],
        },
      },
    });
    expect(withIntent.intent?.scope_filter.dropped).toHaveLength(1);
    expect(withIntent.prompt_assembly.intent).toBe('## Derived intent');
  });

  it('RunStats.cost_usd is optional (traces stored before cost was tracked) and may be null', () => {
    const base = { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0 passed' };
    expect(RunStats.parse(base).cost_usd).toBeUndefined();
    expect(RunStats.parse({ ...base, cost_usd: null }).cost_usd).toBeNull();
  });
});

describe('platform DTOs', () => {
  it('Settings defaults + passthrough', () => {
    const s = Settings.parse({ extra_key: 'x' });
    expect(s.theme).toBe('dark');
    expect((s as Record<string, unknown>).extra_key).toBe('x');
  });

  it('Repo + PrDetail', () => {
    expect(() =>
      Repo.parse({
        id: 'r1',
        workspace_id: 'w1',
        owner: 'acme',
        name: 'payments-api',
        full_name: 'acme/payments-api',
        default_branch: 'main',
        clone_path: null,
        last_polled_at: null,
        created_by: null,
      }),
    ).not.toThrow();
    expect(() =>
      PrDetail.parse({
        number: 482,
        title: 't',
        author: 'a',
        branch: 'b',
        base: 'main',
        head_sha: 'sha',
        additions: 1,
        deletions: 0,
        files_count: 1,
        status: 'open',
        files: [],
        commits: [],
      }),
    ).not.toThrow();
  });

  it('PrMeta.finding_counts is optional, nullable, and needs every severity level', () => {
    const base = {
      number: 482,
      title: 't',
      author: 'a',
      branch: 'b',
      base: 'main',
      head_sha: 'sha',
      additions: 1,
      deletions: 0,
      files_count: 1,
      status: 'needs_review',
    };
    expect(() => PrMeta.parse(base)).not.toThrow();
    expect(PrMeta.parse({ ...base, finding_counts: null }).finding_counts).toBeNull();
    expect(
      PrMeta.parse({ ...base, finding_counts: { CRITICAL: 2, WARNING: 0, SUGGESTION: 1 } })
        .finding_counts,
    ).toEqual({ CRITICAL: 2, WARNING: 0, SUGGESTION: 1 });
    expect(() => PrMeta.parse({ ...base, finding_counts: { CRITICAL: 2 } })).toThrow();
  });
});

describe('pull ref (M4 B3)', () => {
  const ref = {
    id: 'p1',
    repo_id: 'r1',
    number: 7,
    title: 't',
    author: 'a',
    head_sha: 'sha',
    status: 'open',
  };

  it('PullRef parses identity fields and needs id + repo_id', () => {
    expect(PullRef.parse(ref)).toEqual(ref);
    const { id: _id, ...noId } = ref;
    expect(() => PullRef.parse(noId)).toThrow();
    const { repo_id: _r, ...noRepo } = ref;
    expect(() => PullRef.parse(noRepo)).toThrow();
    expect(() => PullRef.parse({ ...ref, status: 'bogus' })).toThrow();
  });

  it('PullRef strips list-only PrMeta fields', () => {
    const parsed = PullRef.parse({ ...ref, score: 90, branch: 'b', finding_counts: null });
    expect(Object.keys(parsed).sort()).toEqual(
      ['author', 'head_sha', 'id', 'number', 'repo_id', 'status', 'title'],
    );
  });
});

describe('review run response (M4 B2)', () => {
  const target = { run_id: 'r1', agent_id: 'a1', agent_name: 'Security Reviewer' };

  it('ReviewRunTarget requires a boolean `attached`', () => {
    expect(ReviewRunTarget.parse({ ...target, attached: true }).attached).toBe(true);
    expect(ReviewRunTarget.parse({ ...target, attached: false }).attached).toBe(false);
    expect(() => ReviewRunTarget.parse(target)).toThrow();
    expect(() => ReviewRunTarget.parse({ ...target, attached: 'yes' })).toThrow();
  });

  it('ReviewRunResponse carries `attached` per run', () => {
    const res = ReviewRunResponse.parse({
      pr_id: 'p1',
      runs: [
        { ...target, attached: false },
        { run_id: 'r2', agent_id: 'a2', agent_name: 'Perf', attached: true },
      ],
      reviews: [],
    });
    expect(res.runs.map((r) => r.attached)).toEqual([false, true]);
  });
});

describe('intent layer contracts (M3)', () => {
  const intent = {
    summary: 'Add rate limiting to the public API',
    in_scope: ['rate limiter middleware'],
    out_of_scope: ['auth refactor'],
    confidence: 'low',
    sources: [
      { kind: 'description', ref: 'PR #482', status: 'empty' },
      { kind: 'spec', ref: 'https://example.com/doc', status: 'unavailable', reason: 'not a GitHub link' },
    ],
    missing_context: ['Linked Jira ticket could not be fetched'],
  };

  it('IntentClassification is the model output: no sources', () => {
    const { sources: _sources, ...classification } = intent;
    expect(() => IntentClassification.parse(classification)).not.toThrow();
    expect(() => IntentClassification.parse({ ...classification, confidence: 'certain' })).toThrow();
  });

  it('PrIntentRecord + PrIntentResponse (stale, empty)', () => {
    const record = PrIntentRecord.parse({
      ...intent,
      pr_id: 'p1',
      head_sha: 'abc1234',
      provider: 'openrouter',
      model: 'google/gemini-2.5-flash-lite',
      derived_at: '2026-11-30T10:00:00.000Z',
      trace: {
        call: 'intent_classifier',
        provider: 'openrouter',
        model: 'google/gemini-2.5-flash-lite',
        parts: [{ name: 'files', chars: 300, tokens_est: 80 }],
        tokens_in: 900,
        tokens_out: 120,
        cost_usd: null,
        attempts: 1,
        duration_ms: 850,
        sources: [{ kind: 'description', ref: 'PR #482', status: 'empty' }],
        confidence: 'low',
      },
    });
    expect(record.trace?.call).toBe('intent_classifier');
    expect(
      PrIntentResponse.parse({ intent: record, stale: true, current_head_sha: 'def5678' }).stale,
    ).toBe(true);
    expect(PrIntentResponse.parse({ intent: null, stale: false, current_head_sha: null }).intent).toBeNull();
  });

  it('DeriveIntentInput.force is optional', () => {
    expect(DeriveIntentInput.parse({})).toEqual({});
    expect(DeriveIntentInput.parse({ force: true }).force).toBe(true);
  });

  it('ModelInfo.structured_output is optional', () => {
    const base = { id: 'm', provider: 'openrouter' };
    expect(ModelInfo.parse(base).structured_output).toBeUndefined();
    expect(ModelInfo.parse({ ...base, structured_output: false }).structured_output).toBe(false);
  });

  it('review_intent defaults to the cheap OpenRouter classifier (D-D)', () => {
    const def = FEATURE_MODELS.find((f) => f.id === 'review_intent');
    expect(def).toMatchObject({ defaultProvider: 'openrouter', defaultModel: 'google/gemini-2.5-flash-lite' });
  });
});
