import { Octokit } from 'octokit';
import type {
  GitHubClient,
  RepoRef,
  PrMeta,
  PrDetail,
  PrStatus,
  GitHubReviewPayload,
  CreateReviewCommentInput,
  PrReviewComment,
  OpenPrPayload,
  CommitFilesPayload,
  IssueMeta,
  IssueRef,
  PriorEntry,
} from '@devdigest/shared';
import { unzipSync } from 'fflate';
import { withRetry, withTimeout } from '../../platform/resilience.js';
import type { CiActions } from '../../modules/ci/ports.js';
import type { WorkflowRunMeta } from '../../modules/ci/domain.js';

const TIMEOUT = 30_000;
/** Hard cap on listFiles pages (GitHub itself stops at 3000 files). */
export const MAX_FILE_PAGES = 30;
/** Prior-PR lookup: only the first files of the PR are searched, with a short history each. */
export const PRIOR_MAX_FILES = 5;
export const PRIOR_COMMITS_PER_FILE = 10;

type ActionsRun = {
  id: number;
  conclusion?: string | null;
  html_url: string;
  head_sha: string;
  pull_requests?: { number: number }[] | null;
  head_repository?: { full_name?: string | null } | null;
  event?: string | null;
  run_started_at?: string | null;
  created_at: string;
  path?: string;
};

function isStatus(err: unknown, status: number): boolean {
  return typeof err === 'object' && err !== null && 'status' in err && err.status === status;
}

function mapStatus(state: string, merged: boolean | undefined): PrStatus {
  if (merged) return 'merged';
  if (state === 'closed') return 'closed';
  return 'open';
}

/**
 * GitHubClient over Octokit REST — thin. PAT auth (fine-grained).
 * Reads PR list/detail/files/commits/issue; posts reviews; opens PRs.
 */
export class OctokitGitHubClient implements GitHubClient, CiActions {
  private octokit: Octokit;

  constructor(token: string) {
    this.octokit = new Octokit({ auth: token });
  }

  async listPullRequests(repo: RepoRef): Promise<PrMeta[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          // Fetch open + recently merged/closed (most-recently-updated first) so
          // the list shows which PRs are merged vs still open — not just open.
          const res = await this.octokit.rest.pulls.list({
            owner: repo.owner,
            repo: repo.name,
            state: 'all',
            sort: 'updated',
            direction: 'desc',
            per_page: 50,
          });
          return res.data.map((pr) => ({
            number: pr.number,
            title: pr.title,
            author: pr.user?.login ?? 'unknown',
            branch: pr.head.ref,
            base: pr.base.ref,
            head_sha: pr.head.sha,
            additions: 0,
            deletions: 0,
            files_count: 0, // not present on the list payload; populated by getPullRequest
            status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
            opened_at: pr.created_at,
            updated_at: pr.updated_at,
          }));
        })(),
        TIMEOUT,
      ),
    );
  }

  async getPullRequest(repo: RepoRef, n: number): Promise<PrDetail> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          let pages = 0;
          const { data: pr } = await this.octokit.rest.pulls.get({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
          });
          // GitHub caps the files listing at 3000 (30 pages of 100).
          const files = await this.octokit.paginate(
            this.octokit.rest.pulls.listFiles,
            { owner: repo.owner, repo: repo.name, pull_number: n, per_page: 100 },
            (res, done) => {
              pages++;
              if (pages >= MAX_FILE_PAGES) done();
              return res.data;
            },
          );
          const { data: commits } = await this.octokit.rest.pulls.listCommits({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          const linkedIssue = await this.resolveLinkedIssue(repo, pr.body ?? '');
          return {
            number: pr.number,
            title: pr.title,
            author: pr.user?.login ?? 'unknown',
            branch: pr.head.ref,
            base: pr.base.ref,
            head_sha: pr.head.sha,
            additions: pr.additions,
            deletions: pr.deletions,
            files_count: pr.changed_files,
            status: mapStatus(pr.state, Boolean(pr.merged_at)) as PrStatus,
            opened_at: pr.created_at,
            updated_at: pr.updated_at,
            body: pr.body,
            files: files.map((f) => ({
              path: f.filename,
              additions: f.additions,
              deletions: f.deletions,
              patch: f.patch,
            })),
            commits: commits.map((c) => ({
              sha: c.sha,
              message: c.commit.message,
              author: c.commit.author?.name ?? c.author?.login ?? 'unknown',
              committed_at: c.commit.author?.date,
            })),
            linked_issue: linkedIssue,
          };
        })(),
        TIMEOUT,
      ),
    );
  }

  /** linked issue via regex on PR body (#123 / closes #123). */
  private async resolveLinkedIssue(repo: RepoRef, body: string): Promise<IssueMeta | undefined> {
    const m = body.match(/(?:closes|fixes|resolves)?\s*#(\d+)/i);
    if (!m?.[1]) return undefined;
    try {
      return await this.getIssue(repo, Number(m[1]));
    } catch {
      return undefined;
    }
  }

  async postReview(
    repo: RepoRef,
    n: number,
    review: GitHubReviewPayload,
  ): Promise<{ id: string }> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.createReview({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            body: review.body,
            event: review.event,
            comments: review.comments?.map((c) => ({
              path: c.path,
              line: c.line,
              body: c.body,
            })),
          });
          return { id: String(res.data.id) };
        })(),
        TIMEOUT,
      ),
    );
  }

  /** Shape an Octokit review-comment payload into our DTO. */
  private mapReviewComment(c: {
    id: number;
    path: string;
    line?: number | null;
    original_line?: number | null;
    side?: string | null;
    body: string;
    user: { login: string } | null;
    created_at: string;
    html_url: string;
    in_reply_to_id?: number;
  }): PrReviewComment {
    return {
      id: c.id,
      path: c.path,
      line: c.line ?? null,
      original_line: c.original_line ?? null,
      side: c.side === 'LEFT' ? 'LEFT' : 'RIGHT',
      body: c.body,
      user: c.user?.login ?? 'unknown',
      created_at: c.created_at,
      html_url: c.html_url,
      in_reply_to_id: c.in_reply_to_id ?? null,
      // GitHub drops `line` when the comment can no longer be placed on the diff.
      is_outdated: c.line == null,
    };
  }

  async listReviewComments(repo: RepoRef, n: number): Promise<PrReviewComment[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.listReviewComments({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            per_page: 100,
          });
          return res.data.map((c) => this.mapReviewComment(c));
        })(),
        TIMEOUT,
      ),
    );
  }

  async createReviewComment(
    repo: RepoRef,
    n: number,
    input: CreateReviewCommentInput,
  ): Promise<PrReviewComment> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          if (input.inReplyTo != null) {
            const res = await this.octokit.rest.pulls.createReplyForReviewComment({
              owner: repo.owner,
              repo: repo.name,
              pull_number: n,
              comment_id: input.inReplyTo,
              body: input.body,
            });
            return this.mapReviewComment(res.data);
          }
          const res = await this.octokit.rest.pulls.createReviewComment({
            owner: repo.owner,
            repo: repo.name,
            pull_number: n,
            commit_id: input.commitId,
            path: input.path,
            line: input.line,
            side: input.side ?? 'RIGHT',
            body: input.body,
          });
          return this.mapReviewComment(res.data);
        })(),
        TIMEOUT,
      ),
    );
  }

  async openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string }> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.create({
            owner: repo.owner,
            repo: repo.name,
            title: payload.title,
            head: payload.head,
            base: payload.base,
            body: payload.body,
          });
          return { url: res.data.html_url };
        })(),
        TIMEOUT,
      ),
    );
  }

  async commitFiles(
    repo: RepoRef,
    payload: CommitFilesPayload,
  ): Promise<{ branch: string }> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const owner = repo.owner;
          const name = repo.name;
          const g = this.octokit.rest.git;

          // Parent commit: the target branch if it already exists, else the base.
          let parentSha: string;
          let branchExists = false;
          try {
            const ref = await g.getRef({ owner, repo: name, ref: `heads/${payload.branch}` });
            parentSha = ref.data.object.sha;
            branchExists = true;
          } catch {
            const baseRef = await g.getRef({ owner, repo: name, ref: `heads/${payload.base}` });
            parentSha = baseRef.data.object.sha;
          }

          // New tree layered on the parent's tree (so unrelated files are kept).
          const parentCommit = await g.getCommit({ owner, repo: name, commit_sha: parentSha });
          const tree = await g.createTree({
            owner,
            repo: name,
            base_tree: parentCommit.data.tree.sha,
            tree: payload.files.map((f) => ({
              path: f.path,
              mode: '100644',
              type: 'blob',
              content: f.contents,
            })),
          });

          const commit = await g.createCommit({
            owner,
            repo: name,
            message: payload.message,
            tree: tree.data.sha,
            parents: [parentSha],
          });

          if (branchExists) {
            await g.updateRef({
              owner,
              repo: name,
              ref: `heads/${payload.branch}`,
              sha: commit.data.sha,
              force: true,
            });
          } else {
            await g.createRef({
              owner,
              repo: name,
              ref: `refs/heads/${payload.branch}`,
              sha: commit.data.sha,
            });
          }
          return { branch: payload.branch };
        })(),
        TIMEOUT,
      ),
    );
  }

  async findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string } | null> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const res = await this.octokit.rest.pulls.list({
            owner: repo.owner,
            repo: repo.name,
            state: 'open',
            head: `${repo.owner}:${branch}`,
            per_page: 1,
          });
          const pr = res.data[0];
          return pr ? { url: pr.html_url } : null;
        })(),
        TIMEOUT,
      ),
    );
  }

  async getIssue(repo: RepoRef, n: number): Promise<IssueMeta> {
    const res = await withRetry(() =>
      withTimeout(
        this.octokit.rest.issues.get({ owner: repo.owner, repo: repo.name, issue_number: n }),
        TIMEOUT,
      ),
    );
    return {
      number: res.data.number,
      title: res.data.title,
      body: res.data.body,
      state: res.data.state,
      is_pull_request: Boolean(res.data.pull_request),
    };
  }

  /** Issues GitHub links as closed by the PR (GraphQL). Throws on error; the caller falls back. */
  async listClosingIssues(repo: RepoRef, n: number): Promise<IssueRef[]> {
    const res = await withRetry(() =>
      withTimeout(
        this.octokit.graphql<{
          repository: {
            pullRequest: {
              closingIssuesReferences: {
                nodes: { number: number; repository: { name: string; owner: { login: string } } }[];
              };
            } | null;
          } | null;
        }>(
          `query($owner: String!, $name: String!, $number: Int!) {
            repository(owner: $owner, name: $name) {
              pullRequest(number: $number) {
                closingIssuesReferences(first: 10) {
                  nodes { number repository { name owner { login } } }
                }
              }
            }
          }`,
          { owner: repo.owner, name: repo.name, number: n },
        ),
        TIMEOUT,
      ),
    );
    const nodes = res.repository?.pullRequest?.closingIssuesReferences.nodes ?? [];
    return nodes.map((x) => ({
      owner: x.repository.owner.login,
      name: x.repository.name,
      number: x.number,
    }));
  }

  /**
   * Text of one file via the contents API. Path and ref travel as Octokit
   * parameters (encoded by Octokit), never concatenated into a URL. Returns
   * null for 404, directories, symlinks/submodules, oversize files (refused on
   * the reported size before decoding) and missing content.
   */
  async getFileContent(
    repo: RepoRef,
    path: string,
    ref: string,
    maxBytes: number,
  ): Promise<string | null> {
    try {
      const { data } = await withRetry(() =>
        withTimeout(
          this.octokit.rest.repos.getContent({ owner: repo.owner, repo: repo.name, path, ref }),
          TIMEOUT,
        ),
      );
      if (Array.isArray(data) || data.type !== 'file' || !('content' in data)) return null;
      if (data.size > maxBytes || data.content === '') return null;
      return Buffer.from(data.content, 'base64').toString('utf8');
    } catch (err) {
      if (typeof err === 'object' && err !== null && 'status' in err && err.status === 404) return null;
      throw err;
    }
  }

  async listPullsTouchingFiles(
    repo: RepoRef,
    files: string[],
    opts: { excludeNumber: number; limit: number },
  ): Promise<PriorEntry[]> {
    return withRetry(() =>
      withTimeout(
        (async () => {
          const base = { owner: repo.owner, repo: repo.name };
          // commit sha → the searched files it touched
          const touched = new Map<string, Set<string>>();
          for (const path of files.slice(0, PRIOR_MAX_FILES)) {
            const { data: commits } = await this.octokit.rest.repos.listCommits({
              ...base,
              path,
              per_page: PRIOR_COMMITS_PER_FILE,
            });
            for (const c of commits) {
              const set = touched.get(c.sha) ?? new Set<string>();
              set.add(path);
              touched.set(c.sha, set);
            }
          }
          const byNumber = new Map<number, PriorEntry>();
          for (const [sha, paths] of touched) {
            const { data: prs } = await this.octokit.rest.repos.listPullRequestsAssociatedWithCommit({
              ...base,
              commit_sha: sha,
            });
            for (const pr of prs) {
              if (pr.number === opts.excludeNumber) continue;
              const prev = byNumber.get(pr.number);
              const merged = new Set([...(prev?.files ?? []), ...paths]);
              byNumber.set(pr.number, {
                number: pr.number,
                title: pr.title,
                author: pr.user?.login ?? 'unknown',
                merged_at: pr.merged_at ?? null,
                url: pr.html_url,
                files: [...merged],
              });
            }
          }
          return [...byNumber.values()]
            .sort((a, b) => {
              if (a.merged_at === b.merged_at) return b.number - a.number;
              if (a.merged_at === null) return 1;
              if (b.merged_at === null) return -1;
              return a.merged_at < b.merged_at ? 1 : -1;
            })
            .slice(0, opts.limit);
        })(),
        TIMEOUT,
      ),
    );
  }

  async currentLogin(): Promise<string> {
    const res = await withRetry(() =>
      withTimeout(this.octokit.rest.users.getAuthenticated(), TIMEOUT),
    );
    return res.data.login;
  }

  // ---- GitHub Actions (ci module) -------------------------------------------

  /**
   * Completed runs of one workflow file. A workflow that exists only on a
   * branch answers 404 on the per-file route, so fall back to the repository's
   * pull_request runs filtered by workflow path.
   */
  async listCompletedWorkflowRuns(
    repo: RepoRef,
    workflowFile: string,
    limit: number,
  ): Promise<WorkflowRunMeta[]> {
    const a = this.octokit.rest.actions;
    let runs: ActionsRun[];
    try {
      const res = await withRetry(() =>
        withTimeout(
          a.listWorkflowRuns({
            owner: repo.owner,
            repo: repo.name,
            workflow_id: workflowFile,
            status: 'completed',
            per_page: limit,
          }),
          TIMEOUT,
        ),
      );
      runs = res.data.workflow_runs;
    } catch (err) {
      if (!isStatus(err, 404)) throw err;
      const res = await withRetry(() =>
        withTimeout(
          a.listWorkflowRunsForRepo({
            owner: repo.owner,
            repo: repo.name,
            event: 'pull_request',
            status: 'completed',
            per_page: 100,
          }),
          TIMEOUT,
        ),
      );
      runs = res.data.workflow_runs.filter((r) => r.path === `.github/workflows/${workflowFile}`);
    }
    return runs.slice(0, limit).map((r) => ({
      id: r.id,
      conclusion: r.conclusion ?? null,
      html_url: r.html_url,
      head_sha: r.head_sha,
      pr_number: r.pull_requests?.[0]?.number ?? null,
      head_repo: r.head_repository?.full_name ?? null,
      event: r.event ?? null,
      run_started_at: r.run_started_at ?? null,
      created_at: r.created_at,
    }));
  }

  async findRunArtifact(
    repo: RepoRef,
    runId: number,
    name: string,
  ): Promise<{ id: number; size_bytes: number; expired: boolean } | null> {
    const res = await withRetry(() =>
      withTimeout(
        this.octokit.rest.actions.listWorkflowRunArtifacts({
          owner: repo.owner,
          repo: repo.name,
          run_id: runId,
          name,
        }),
        TIMEOUT,
      ),
    );
    const found = res.data.artifacts.find((x) => x.name === name);
    return found ? { id: found.id, size_bytes: found.size_in_bytes, expired: found.expired } : null;
  }

  /**
   * One file of an artifact zip. The declared and the inflated size are both
   * checked against `maxBytes`; an expired artifact (410) answers null.
   */
  async downloadArtifactFile(
    repo: RepoRef,
    artifactId: number,
    fileName: string,
    maxBytes: number,
  ): Promise<{ text: string } | { tooLarge: true } | null> {
    let data: unknown;
    try {
      const res = await withRetry(() =>
        withTimeout(
          this.octokit.rest.actions.downloadArtifact({
            owner: repo.owner,
            repo: repo.name,
            artifact_id: artifactId,
            archive_format: 'zip',
          }),
          TIMEOUT,
        ),
      );
      data = res.data;
    } catch (err) {
      if (isStatus(err, 410) || isStatus(err, 404)) return null;
      throw err;
    }
    if (!(data instanceof ArrayBuffer)) return null;
    let tooLarge = false;
    const out = unzipSync(new Uint8Array(data), {
      filter: (file) => {
        if (file.name !== fileName) return false;
        if (file.originalSize > maxBytes) {
          tooLarge = true;
          return false;
        }
        return true;
      },
    });
    if (tooLarge) return { tooLarge: true };
    const bytes = out[fileName];
    if (!bytes) return null;
    if (bytes.byteLength > maxBytes) return { tooLarge: true };
    return { text: Buffer.from(bytes).toString('utf8') };
  }
}
