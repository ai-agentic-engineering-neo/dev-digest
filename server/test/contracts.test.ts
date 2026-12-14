import { describe, it, expect } from 'vitest';
import {
  Review,
  Finding,
  Intent,
  BlastCaller,
  BlastRadius,
  PrBrief,
  PrBriefResponse,
  ReviewFocusItem,
  PrFile,
  Risks,
  PrHistory,
  SmartDiff,
  Conformance,
  OnboardingTour,
  OnboardingTourResponse,
  EvalRunSummary,
  EvalExpectation,
  EvalRunStartInput,
  EvalCase,
  EvalCaseFile,
  SkillEvalRunStartInput,
  EvalPromoteBody,
  EvalPromoteResult,
  MemoryItem,
  RunTrace,
  Settings,
  Repo,
  PrDetail,
  CiInstallInput,
  CiRunsQuery,
  RunRequest,
  RunSummary,
  ReviewRunResponse,
  MultiAgentRun,
  MAX_AGENTS_PER_RUN,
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
      Intent.parse({ intent: 'x', in_scope: ['a'], out_of_scope: ['b'] }),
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
        {
          role: 'tests',
          files: [{ path: 'a.test.ts', additions: 12, deletions: 1, finding_lines: [] }],
        },
      ],
      split_suggestion: { too_big: false, total_lines: 285, proposed_splits: [] },
    });
    expect(d.groups[0]!.role).toBe('core');
    expect(d.groups[1]!.role).toBe('tests');
  });

  it('BlastRadius: degraded/reason are optional, reason is a closed set', () => {
    const old = { changed_symbols: [], downstream: [], summary: '' };
    expect(BlastRadius.parse(old)).toEqual(old);
    expect(
      PrBrief.shape.blast.parse(old),
      'a stored PrBrief payload without the new fields still parses',
    ).toEqual(old);
    expect(BlastRadius.parse({ ...old, degraded: false, reason: null }).reason).toBeNull();
    expect(BlastRadius.parse({ ...old, degraded: true, reason: 'flag_off' }).reason).toBe(
      'flag_off',
    );
    expect(BlastRadius.safeParse({ ...old, reason: 'other' }).success).toBe(false);
  });

  it('BlastCaller: endpoints and crons are optional string lists', () => {
    const old = { name: 'list', file: 'a.ts', line: 1 };
    expect(BlastCaller.parse(old)).toEqual(old);
    const full = { ...old, endpoints: ['GET /x'], crons: [] };
    expect(BlastCaller.parse(full)).toEqual(full);
    expect(BlastCaller.safeParse({ ...old, endpoints: 'GET /x' }).success).toBe(false);
    expect(BlastCaller.safeParse({ ...old, crons: [1] }).success).toBe(false);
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
    const tour = {
      mode: 'full',
      status_reasons: [],
      generated_at: '2026-12-03T00:00:00.000Z',
      commit_sha: 'abc123',
      index_sha: 'abc123',
      files_indexed: 42,
      model: { provider: 'openai', model: 'gpt-4.1' },
      architecture: { body: '# Arch', diagram: 'graph TD; A-->B', note: null },
      critical_paths: { items: [{ path: 'src/a.ts', reason: 'entry' }], note: null },
      run_steps: { items: [{ command: 'pnpm dev' }], note: null },
      reading_path: { items: [{ path: 'README.md', why: '' }], note: null },
      first_tasks: {
        items: [{ title: 'T', why: 'w', files: ['src/a.ts'], difficulty: 'easy' }],
        note: null,
      },
    };
    expect(OnboardingTour.parse(tour)).toEqual(tour);
    expect(() =>
      OnboardingTourResponse.parse({
        tour,
        readiness: {
          cloned: true,
          index_status: 'full',
          files_indexed: 42,
          index_sha: 'abc123',
          stale: false,
          model: { provider: 'openai', model: 'gpt-4.1' },
        },
      }),
    ).not.toThrow();
    expect(OnboardingTour.safeParse({ ...tour, mode: 'bogus' }).success).toBe(false);
    // a full EvalRunSummary fixture parses
    const uuid = '11111111-1111-4111-8111-111111111111';
    expect(() =>
      EvalRunSummary.parse({
        id: uuid,
        agent_id: uuid,
        agent_name: 'Security Reviewer',
        status: 'succeeded',
        reason: null,
        started_at: '2026-12-09T00:00:00.000Z',
        finished_at: '2026-12-09T00:01:00.000Z',
        duration_ms: 60000,
        agent_version: 3,
        provider: 'openai',
        model: 'gpt-4.1',
        strategy: 'auto',
        skills: [{ id: 's1', name: 'sec', version: 1 }],
        dataset_version: 2,
        case_count: 4,
        trials: 1,
        progress: { completed: 4, total: 4 },
        metrics: {
          recall: 0.8,
          precision: 0.9,
          grounding_pass_rate: 1,
          cases_passed: 3,
          cases_scored: 4,
          invalid_citations: 0,
          unlabelled_findings: 1,
        },
        cost_usd: 0.12,
        cost_partial: false,
      }),
    ).not.toThrow();
    // whole_diff and range expectations parse
    expect(EvalExpectation.safeParse({ kind: 'must_not_flag', scope: 'whole_diff' }).success).toBe(true);
    expect(
      EvalExpectation.safeParse({ kind: 'must_find', file: 'a.ts', start_line: 2, end_line: 5 }).success,
    ).toBe(true);
    // a reversed range is rejected
    expect(
      EvalExpectation.safeParse({ kind: 'must_find', file: 'a.ts', start_line: 5, end_line: 2 }).success,
    ).toBe(false);
    // trials is bounded to 1..5 and defaults to 1
    expect(EvalRunStartInput.safeParse({ trials: 0 }).success).toBe(false);
    expect(EvalRunStartInput.safeParse({ trials: 6 }).success).toBe(false);
    expect(EvalRunStartInput.parse({}).trials).toBe(1);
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
      stats: { duration_ms: 8200, tokens_in: 14820, tokens_out: 1240, findings: 3, grounding: '3/3 passed' },
      prompt_assembly: { system: 's', user: 'u' },
      tool_calls: [{ tool: 'read_file', args: "'src/config.ts'", meta: '1,240 bytes', ms: 120 }],
      raw_output: '{}',
      memory_pulled: [{ pr: 288, text: 'verified via stripe-signature' }],
      specs_read: ['specs/security-baseline.md'],
      log: [{ t: '00.00', kind: 'info', msg: 'started' }],
    });
    expect(trace.tool_calls).toHaveLength(1);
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
});

describe('PrBrief contract', () => {
  const base = {
    summary: 'Adds X',
    risks: { risks: [] },
    review_focus: [{ file: 'a.ts', line: 3, reason: 'core change' }],
    head_sha: 'abc',
    generated_at: '2026-12-04T00:00:00.000Z',
    provider: 'openai',
    model: 'gpt',
    tokens_in: 1,
    tokens_out: 2,
    cost_usd: null,
    missing_inputs: [{ input: 'blast', status: 'degraded', reason: 'flag_off' }],
  };

  it('parses a full brief', () => {
    const full = {
      ...base,
      intent: { intent: 'x', in_scope: [], out_of_scope: [] },
      blast: { changed_symbols: [], downstream: [], summary: '' },
      history: { history: [] },
    };
    expect(PrBrief.parse(full)).toEqual(full);
  });

  it('parses a brief without intent/blast/history', () => {
    expect(PrBrief.safeParse(base).success).toBe(true);
  });

  it('rejects the old shape without summary', () => {
    const old = {
      intent: { intent: 'x', in_scope: [], out_of_scope: [] },
      blast: { changed_symbols: [], downstream: [], summary: '' },
      risks: { risks: [] },
      history: { history: [] },
    };
    expect(PrBrief.safeParse(old).success).toBe(false);
  });

  it('rejects a review focus item with line 0', () => {
    expect(ReviewFocusItem.safeParse({ file: 'a.ts', line: 0, reason: 'r' }).success).toBe(false);
  });

  it('parses a response with brief null', () => {
    expect(
      PrBriefResponse.safeParse({ brief: null, stale: false, current_head_sha: 'abc' }).success,
    ).toBe(true);
  });

  it('PrFile status is optional and closed', () => {
    const f = { path: 'a.ts', additions: 1, deletions: 0 };
    expect(PrFile.safeParse(f).success).toBe(true);
    expect(PrFile.safeParse({ ...f, status: 'modified' }).success).toBe(true);
    expect(PrFile.safeParse({ ...f, status: 'bogus' }).success).toBe(false);
  });
});

describe('Eval promote contracts', () => {
  it('EvalPromoteBody accepts a positive integer version', () => {
    // a valid expected version parses
    expect(EvalPromoteBody.safeParse({ expected_agent_version: 3 }).success).toBe(true);
  });

  it.each([
    ['missing', {}],
    ['zero', { expected_agent_version: 0 }],
    ['negative', { expected_agent_version: -1 }],
    ['non-integer', { expected_agent_version: 1.5 }],
    ['string', { expected_agent_version: '3' }],
    ['unknown key', { expected_agent_version: 3, system_prompt: 'x' }],
  ])('EvalPromoteBody rejects %s', (_name, body) => {
    // invalid or extra input is rejected
    expect(EvalPromoteBody.safeParse(body).success).toBe(false);
  });

  it('EvalPromoteResult parses a fixture', () => {
    // a well-formed result parses
    expect(
      EvalPromoteResult.safeParse({
        agent_id: '11111111-1111-4111-8111-111111111111',
        agent_version_before: 4,
        agent_version_after: 5,
        restored_from_version: 2,
      }).success,
    ).toBe(true);
  });
});

describe('Skill eval contracts', () => {
  const caseFile = {
    schema_version: 1,
    name: 'c',
    pr_meta: { title: 't', description: null },
    diff: 'diff --git a/a.ts b/a.ts',
    expectations: [{ kind: 'must_not_flag', scope: 'whole_diff' }],
  };

  it('EvalCaseFile accepts object fields and strips unknown keys', () => {
    // a well-formed file with optional fields parses and drops unknown keys
    const r = EvalCaseFile.safeParse({ ...caseFile, practices: ['p'], threshold: 0.5, extra: 1 });
    expect(r.success).toBe(true);
    expect(r.success && 'extra' in r.data).toBe(false);
  });

  it('EvalCaseFile rejects schema_version 2', () => {
    // an unknown schema version is rejected
    expect(EvalCaseFile.safeParse({ ...caseFile, schema_version: 2 }).success).toBe(false);
  });

  it('SkillEvalRunStartInput bounds trials to 1..5', () => {
    const host_agent_id = '11111111-1111-4111-8111-111111111111';
    // trials 0 and 6 are rejected, default is 1
    expect(SkillEvalRunStartInput.safeParse({ host_agent_id, trials: 0 }).success).toBe(false);
    expect(SkillEvalRunStartInput.safeParse({ host_agent_id, trials: 6 }).success).toBe(false);
    expect(SkillEvalRunStartInput.parse({ host_agent_id }).trials).toBe(1);
  });

  it('EvalCase accepts agent_id null for skill-owned cases', () => {
    // a skill-owned case has agent_id null and a skill_id
    const r = EvalCase.safeParse({
      id: '11111111-1111-4111-8111-111111111111',
      agent_id: null,
      skill_id: '22222222-2222-4222-8222-222222222222',
      name: 'n',
      status: 'confirmed',
      input_diff: 'd',
      input_files: [],
      pr_meta: { title: 't', description: null },
      expectations: caseFile.expectations,
      source_finding_id: null,
      notes: null,
      created_at: 'x',
      updated_at: 'x',
      last_result: null,
    });
    expect(r.success).toBe(true);
  });
});

describe('Agent CI export contracts', () => {
  it('CiInstallInput applies defaults and accepts a valid body', () => {
    const r = CiInstallInput.parse({ repo: 'acme/app', triggers: ['opened'] });
    // default action is open_pr
    expect(r.action).toBe('open_pr');
    // default post_as is github_review
    expect(r.post_as).toBe('github_review');
  });

  it('CiInstallInput rejects an invalid repo and empty triggers', () => {
    // a repo without owner/name shape is rejected
    expect(CiInstallInput.safeParse({ repo: 'nope', triggers: ['opened'] }).success).toBe(false);
    // an empty triggers list is rejected (REQ-14)
    expect(CiInstallInput.safeParse({ repo: 'acme/app', triggers: [] }).success).toBe(false);
  });

  it('CiRunsQuery coerces page from a string and defaults to 1', () => {
    // querystring "3" becomes the number 3
    expect(CiRunsQuery.parse({ page: '3' }).page).toBe(3);
    // missing page defaults to 1
    expect(CiRunsQuery.parse({}).page).toBe(1);
    // page 0 is rejected
    expect(CiRunsQuery.safeParse({ page: '0' }).success).toBe(false);
  });
});

describe('Multi-agent review contracts', () => {
  const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const baseTrace = {
    config: { agent: 'A', model: 'm' },
    stats: { duration_ms: 1, tokens_in: 1, tokens_out: 1, findings: 0, grounding: '0/0 passed' },
    prompt_assembly: { system: 's', user: 'u' },
    tool_calls: [],
    raw_output: '{}',
    memory_pulled: [],
    specs_read: [],
    log: [],
  };

  it('RunRequest keeps the legacy shapes and an empty body', () => {
    // Legacy bodies still parse unchanged.
    expect(RunRequest.safeParse({}).success).toBe(true);
    expect(RunRequest.safeParse({ agentId: 'a' }).success).toBe(true);
    expect(RunRequest.safeParse({ all: true }).success).toBe(true);
  });

  it('RunRequest accepts agentIds up to the distinct limit and rejects empty or oversized', () => {
    // An empty array is rejected (422).
    expect(RunRequest.safeParse({ agentIds: [] }).success).toBe(false);
    // The maximum number of distinct ids is accepted.
    const ten = Array.from({ length: MAX_AGENTS_PER_RUN }, (_, i) => uuid(i));
    expect(RunRequest.safeParse({ agentIds: ten }).success).toBe(true);
    // One more distinct id is rejected.
    expect(RunRequest.safeParse({ agentIds: [...ten, uuid(99)] }).success).toBe(false);
    // Non-uuid ids are rejected.
    expect(RunRequest.safeParse({ agentIds: ['nope'] }).success).toBe(false);
  });

  it('RunRequest rejects agentIds mixed with agentId or all', () => {
    // Mixing the multi-agent form with a legacy field is rejected.
    expect(RunRequest.safeParse({ agentIds: [uuid(1)], agentId: 'a' }).success).toBe(false);
    expect(RunRequest.safeParse({ agentIds: [uuid(1)], all: true }).success).toBe(false);
  });

  it('RunRequest accepts duplicate ids (counted once toward the limit)', () => {
    // 12 entries with only 2 distinct ids pass.
    const dup = Array.from({ length: 12 }, (_, i) => uuid(i % 2));
    expect(RunRequest.safeParse({ agentIds: dup }).success).toBe(true);
  });

  it('RunTrace without grounding_gate (old trace) parses; with it parses too', () => {
    // A trace stored before the feature has no gate decisions.
    expect(RunTrace.parse(baseTrace).grounding_gate).toBeUndefined();
    // A trace with decisions keeps them.
    const t = RunTrace.parse({
      ...baseTrace,
      grounding_gate: {
        reached: true,
        decisions: [
          { title: 'x', file: 'a.ts', start_line: 1, end_line: 2, status: 'kept', reason: null },
          { title: 'y', file: 'a.ts', start_line: 3, end_line: 3, status: 'dropped', reason: 'outside diff' },
        ],
      },
    });
    expect(t.grounding_gate?.decisions).toHaveLength(2);
    // An unknown decision status is rejected.
    expect(
      RunTrace.safeParse({
        ...baseTrace,
        grounding_gate: {
          reached: true,
          decisions: [{ title: 'x', file: 'a', start_line: 1, end_line: 1, status: 'maybe', reason: null }],
        },
      }).success,
    ).toBe(false);
  });

  it('RunSummary parses without started_at/finished_at; ReviewRunResponse needs multi_agent_run_id', () => {
    const summary = {
      run_id: 'r', agent_id: null, agent_name: null, provider: null, model: null, status: 'queued',
      error: null, duration_ms: null, tokens_in: null, tokens_out: null, cost_usd: null,
      findings_count: null, grounding: null, ran_at: null, score: null, blockers: null,
    };
    // Old rows without the new timestamps parse.
    expect(RunSummary.safeParse(summary).success).toBe(true);
    expect(RunSummary.safeParse({ ...summary, started_at: 't', finished_at: null }).success).toBe(true);
    // The response carries the id (or null for legacy requests).
    expect(ReviewRunResponse.safeParse({ pr_id: 'p', runs: [], reviews: [], multi_agent_run_id: null }).success).toBe(true);
    expect(ReviewRunResponse.safeParse({ pr_id: 'p', runs: [], reviews: [] }).success).toBe(false);
  });

  it('MultiAgentRun parses a minimal run', () => {
    // A run with no columns still satisfies the contract.
    expect(
      MultiAgentRun.safeParse({
        id: 'm', pr_id: 'p', pr_number: null, pr_title: null, ran_at: 't', status: 'running',
        agent_count: 0, diff_only: false, total_duration_ms: 0, total_cost_usd: null,
        duplicates_grouped: 0, columns: [], groups: [], conflicts: [],
      }).success,
    ).toBe(true);
  });
});
