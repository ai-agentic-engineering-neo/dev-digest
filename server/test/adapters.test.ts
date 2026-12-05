import { describe, it, expect } from 'vitest';
import { Review } from '@devdigest/shared';
import {
  MockLLMProvider,
  MockGitClient,
  MockGitHubClient,
  MockCodeIndex,
  MockEmbedder,
} from '../src/adapters/mocks.js';
import { assemblePrompt } from '../src/platform/prompt.js';
import { groundFindings } from '../src/platform/grounding.js';
import { estimateCost } from '../src/adapters/llm/pricing.js';
import { OctokitGitHubClient } from '../src/adapters/github/octokit.js';

describe('mock adapters (no network)', () => {
  it('MockGitClient.diff parses into hunks with new line numbers', async () => {
    const git = new MockGitClient();
    const diff = await git.diff();
    expect(diff.files[0]!.path).toBe('src/config.ts');
    expect(diff.files[0]!.hunks[0]!.newLineNumbers.length).toBeGreaterThan(0);
  });

  it('MockGitHubClient records posted reviews and opened PRs', async () => {
    const gh = new MockGitHubClient();
    await gh.postReview({ owner: 'a', name: 'b' }, 482, { body: 'x', event: 'COMMENT' });
    expect(gh.posted).toHaveLength(1);
    const { url } = await gh.openPullRequest({ owner: 'a', name: 'b' }, {
      title: 't',
      head: 'h',
      base: 'main',
      body: 'b',
    });
    expect(url).toContain('github.com');
  });

  it('MockCodeIndex + MockEmbedder return deterministic shapes', async () => {
    const ci = new MockCodeIndex();
    expect((await ci.symbols({ owner: 'a', name: 'b' }))[0]!.name).toBe('rateLimit');
    const emb = await new MockEmbedder().embed(['a', 'b']);
    expect(emb[0]!).toHaveLength(1536);
  });
});

describe('structured review pipeline (mock LLM → grounding)', () => {
  it('runs assemble → completeStructured(Review) → groundFindings end-to-end', async () => {
    // a fixture review where one finding is grounded and one is hallucinated
    const fixture = {
      verdict: 'request_changes',
      summary: 'secret key committed',
      score: 38,
      findings: [
        {
          id: 'f1',
          severity: 'CRITICAL',
          category: 'security',
          title: 'Hardcoded Stripe secret key',
          file: 'src/config.ts',
          start_line: 11,
          end_line: 11,
          rationale: 'sk_live in diff',
          confidence: 0.98,
          kind: 'finding',
        },
        {
          id: 'f-hallucinated',
          severity: 'WARNING',
          category: 'bug',
          title: 'phantom finding on a line not in the diff',
          file: 'src/config.ts',
          start_line: 999,
          end_line: 999,
          rationale: 'not real',
          confidence: 0.3,
          kind: 'finding',
        },
      ],
    };
    const llm = new MockLLMProvider('openai', { structured: fixture });
    const git = new MockGitClient();
    const diff = await git.diff();

    const { messages } = assemblePrompt({
      system: 'security reviewer',
      diff: diff.raw,
      task: 'Review PR #482',
    });
    const result = await llm.completeStructured({
      model: 'gpt-4.1',
      schema: Review,
      schemaName: 'Review',
      messages,
    });
    expect(result.data.findings).toHaveLength(2);

    const grounded = groundFindings(result.data.findings, diff);
    expect(grounded.kept).toHaveLength(1); // the real one survives
    expect(grounded.kept[0]!.id).toBe('f1');
    expect(grounded.dropped[0]!.finding.id).toBe('f-hallucinated');
    expect(llm.calls.find((c) => c.method === 'completeStructured')).toBeTruthy();
  });
});

describe('pricing / cost discipline', () => {
  it('estimates cost for known models and returns null for unknown', () => {
    expect(estimateCost('gpt-4o-mini', 1_000_000, 0)).toBeCloseTo(0.15, 5);
    expect(estimateCost('some-future-model', 1000, 1000)).toBeNull();
  });
});

describe('OctokitGitHubClient (stubbed Octokit)', () => {
  const repo = { owner: 'o', name: 'r' };
  function clientWith(octokit: unknown): OctokitGitHubClient {
    const c = new OctokitGitHubClient('token');
    (c as unknown as { octokit: unknown }).octokit = octokit;
    return c;
  }
  const contents = (data: unknown) => ({ rest: { repos: { getContent: async () => ({ data }) } } });

  it('getFileContent decodes a small file', async () => {
    const c = clientWith(
      contents({ type: 'file', size: 5, content: Buffer.from('hello').toString('base64') }),
    );
    expect(await c.getFileContent(repo, 'docs/x.md', 'abc', 100)).toBe('hello');
  });

  it('getFileContent refuses a directory, an oversize file and a symlink', async () => {
    expect(await clientWith(contents([{ type: 'file' }])).getFileContent(repo, 'docs', 'abc', 100)).toBeNull();
    expect(
      await clientWith(contents({ type: 'file', size: 101, content: 'AAAA' })).getFileContent(repo, 'x.md', 'abc', 100),
    ).toBeNull();
    expect(
      await clientWith(contents({ type: 'symlink', size: 1, content: 'AAAA' })).getFileContent(repo, 'x.md', 'abc', 100),
    ).toBeNull();
  });

  it('getFileContent returns null on 404', async () => {
    const c = clientWith({
      rest: { repos: { getContent: async () => { throw Object.assign(new Error('nf'), { status: 404 }); } } },
    });
    expect(await c.getFileContent(repo, 'x.md', 'abc', 100)).toBeNull();
  });

  it('getIssue flags a pull request', async () => {
    const issue = (extra: object) =>
      clientWith({
        rest: { issues: { get: async () => ({ data: { number: 1, title: 't', body: null, state: 'open', ...extra } }) } },
      });
    expect((await issue({ pull_request: { url: 'u' } }).getIssue(repo, 1)).is_pull_request).toBe(true);
    expect((await issue({}).getIssue(repo, 1)).is_pull_request).toBe(false);
  });

  describe('listPullsTouchingFiles', () => {
    const pr = (number: number, merged_at: string | null) => ({
      number,
      title: `pr ${number}`,
      user: { login: 'ana' },
      merged_at,
      html_url: `https://github.com/o/r/pull/${number}`,
    });
    // a.ts: commits c1, c2; b.ts: commits c2, c3. c1 → #3 (merged), c2 → #3 and #7 (current), c3 → #4 (unmerged), #5 (merged later).
    const history: Record<string, string[]> = { 'a.ts': ['c1', 'c2'], 'b.ts': ['c2', 'c3'] };
    const assoc: Record<string, ReturnType<typeof pr>[]> = {
      c1: [pr(3, '2026-01-01T00:00:00Z')],
      c2: [pr(3, '2026-01-01T00:00:00Z'), pr(7, '2026-03-01T00:00:00Z')],
      c3: [pr(4, null), pr(5, '2026-02-01T00:00:00Z')],
    };
    const stub = () =>
      clientWith({
        rest: {
          repos: {
            listCommits: async ({ path }: { path: string }) => ({ data: (history[path] ?? []).map((sha) => ({ sha })) }),
            listPullRequestsAssociatedWithCommit: async ({ commit_sha }: { commit_sha: string }) => ({
              data: assoc[commit_sha] ?? [],
            }),
          },
        },
      });

    it('drops the current PR, merges files, sorts newest merge first with unmerged last', async () => {
      const out = await stub().listPullsTouchingFiles(repo, ['a.ts', 'b.ts'], { excludeNumber: 7, limit: 10 });
      expect(out.map((p) => p.number)).toEqual([5, 3, 4]);
      expect(out.find((p) => p.number === 3)?.files.sort()).toEqual(['a.ts', 'b.ts']);
      expect(out.find((p) => p.number === 4)?.merged_at).toBeNull();
    });

    it('respects the limit', async () => {
      const out = await stub().listPullsTouchingFiles(repo, ['a.ts', 'b.ts'], { excludeNumber: 7, limit: 2 });
      expect(out.map((p) => p.number)).toEqual([5, 3]);
    });
  });
});
