// Covers:
// - AC-40: the artifact written by runCi carries `blockers` and `verdict` from the deterministic gate
//   (one grounded CRITICAL with ci_fail_on=critical -> blockers 1, request_changes, despite the model saying approve)
// - AC-40: zero grounded findings -> blockers 0, verdict approve
// - AC-40: ci_fail_on=never with a CRITICAL -> blockers 0, verdict comment
// - AC-41: post_as none -> no POST; pr_comment -> one POST to /issues/<n>/comments; github_review -> one POST to /pulls/<n>/reviews
// - AC-42: zero findings with github_review -> the review request body has event COMMENT
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { LLMProvider, StructuredResult, Review } from '@devdigest/shared';
import { runCi, type RunCiDeps } from './run.js';
import type { FetchLike } from './github.js';

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -9,3 +9,4 @@
 host: 'localhost',
+apiKey: 'sk_live_abcdef123456',
 port: 3000,
 timeout: 30,
`;

const manifestYaml = (failOn: string): string => `
name: "Security Reviewer"
provider: "openrouter"
model: "deepseek/deepseek-v4-flash"
system_prompt: "Review this PR for security issues."
skills: []
strategy: "single-pass"
ci_fail_on: "${failOn}"
`;

// The model's own verdict is deliberately 'approve': the artifact must ignore it.
const ONE_CRITICAL: Review = {
  verdict: 'approve',
  summary: 'fine',
  score: 95,
  findings: [
    {
      id: 'f1',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded secret',
      file: 'src/config.ts',
      start_line: 10,
      end_line: 10,
      rationale: 'literal key',
      confidence: 0.97,
      kind: 'finding',
    },
  ],
};

// A finding on a line outside every hunk: the grounding gate drops it -> zero findings.
const ZERO_GROUNDED: Review = {
  verdict: 'request_changes',
  summary: 'phantom',
  score: 40,
  findings: [{ ...ONE_CRITICAL.findings[0]!, id: 'ghost', start_line: 999, end_line: 999 }],
};

function stubLlm(review: Review): LLMProvider {
  return {
    id: 'openrouter',
    async listModels() {
      return [];
    },
    async complete() {
      throw new Error('not used');
    },
    async completeStructured<T>(): Promise<StructuredResult<T>> {
      return {
        data: review as unknown as T,
        model: 'deepseek/deepseek-v4-flash',
        tokensIn: 1,
        tokensOut: 1,
        costUsd: 0.001,
        raw: JSON.stringify(review),
        attempts: 1,
      };
    },
    async embed() {
      return [];
    },
  };
}

function fetchRecorder(): { fetchImpl: FetchLike; calls: { url: string; method: string; body?: string }[] } {
  const calls: { url: string; method: string; body?: string }[] = [];
  const fetchImpl = (async (input: unknown, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? 'GET', body: init?.body as string | undefined });
    return new Response('{}', { status: 200 });
  }) as unknown as FetchLike;
  return { fetchImpl, calls };
}

describe('runCi artifact verdict, blockers and posting', () => {
  let dir: string;
  let resultPath: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'devdigest-runner-verdict-'));
    mkdirSync(path.join(dir, 'agents'), { recursive: true });
    mkdirSync(path.join(dir, 'skills'), { recursive: true });
    writeFileSync(path.join(dir, 'agents', 'security-reviewer.yaml'), manifestYaml('critical'));
    writeFileSync(
      path.join(dir, 'event.json'),
      JSON.stringify({
        pull_request: { number: 42, title: 'Add feature X', body: 'body', head: { repo: { fork: false } } },
      }),
    );
    resultPath = path.join(dir, 'devdigest-result.json');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function deps(review: Review, overrides: Partial<RunCiDeps> = {}): RunCiDeps {
    return {
      devdigestDir: dir,
      env: {
        GITHUB_REPOSITORY: 'acme/widgets',
        GITHUB_EVENT_PATH: path.join(dir, 'event.json'),
        GITHUB_TOKEN: 'ghp_test_token',
      },
      llm: stubLlm(review),
      postAs: 'none',
      resultPath,
      fetchImpl: fetchRecorder().fetchImpl,
      fetchDiff: async () => DIFF,
      ...overrides,
    };
  }

  const readArtifact = (): Record<string, unknown> =>
    JSON.parse(readFileSync(resultPath, 'utf8')) as Record<string, unknown>;

  it('AC-40: one CRITICAL with ci_fail_on=critical writes blockers 1 and verdict request_changes', async () => {
    const result = await runCi(deps(ONE_CRITICAL));

    expect(result.error).toBeUndefined();
    const artifact = readArtifact();
    expect(artifact.blockers).toBe(1);
    expect(artifact.verdict).toBe('request_changes');
  });

  it('AC-40: zero grounded findings writes blockers 0 and verdict approve', async () => {
    const result = await runCi(deps(ZERO_GROUNDED));

    expect(result.error).toBeUndefined();
    const artifact = readArtifact();
    expect(artifact.findings_count).toBe(0);
    expect(artifact.blockers).toBe(0);
    expect(artifact.verdict).toBe('approve');
  });

  it('AC-40: ci_fail_on=never with a CRITICAL finding writes blockers 0 and verdict comment', async () => {
    writeFileSync(path.join(dir, 'agents', 'security-reviewer.yaml'), manifestYaml('never'));
    const result = await runCi(deps(ONE_CRITICAL));

    expect(result.error).toBeUndefined();
    const artifact = readArtifact();
    expect(artifact.blockers).toBe(0);
    expect(artifact.verdict).toBe('comment');
  });

  it('AC-41: post_as none makes no POST', async () => {
    const { fetchImpl, calls } = fetchRecorder();
    await runCi(deps(ONE_CRITICAL, { postAs: 'none', fetchImpl }));

    expect(calls).toHaveLength(0);
  });

  it('AC-41: post_as pr_comment makes one POST to /issues/<n>/comments', async () => {
    const { fetchImpl, calls } = fetchRecorder();
    await runCi(deps(ONE_CRITICAL, { postAs: 'pr_comment', fetchImpl }));

    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toContain('/repos/acme/widgets/issues/42/comments');
  });

  it('AC-41: post_as github_review makes one POST to /pulls/<n>/reviews', async () => {
    const { fetchImpl, calls } = fetchRecorder();
    await runCi(deps(ONE_CRITICAL, { postAs: 'github_review', fetchImpl }));

    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toContain('/repos/acme/widgets/pulls/42/reviews');
  });

  it('AC-42: zero findings posts a review with event COMMENT, never APPROVE', async () => {
    const { fetchImpl, calls } = fetchRecorder();
    await runCi(deps(ZERO_GROUNDED, { postAs: 'github_review', fetchImpl }));

    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]!.body!).event).toBe('COMMENT');
  });
});
