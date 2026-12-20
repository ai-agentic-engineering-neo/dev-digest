import type {
  GitProviderClient, RepoRef, PrMeta, PrDetail, PrReviewComment, CreateReviewCommentInput,
  GitHubReviewPayload, OpenPrPayload, CommitFilesPayload, IssueMeta,
} from '@devdigest/shared';

type Refs = { base_sha: string; start_sha: string; head_sha: string };
type MergeRequest = {
  iid: number; title: string; author: { username: string }; source_branch: string;
  target_branch: string; sha: string; state: string; created_at: string; updated_at: string;
  description: string | null; diff_refs?: Refs; web_url: string;
};
type Change = { old_path: string; new_path: string; diff: string; too_large?: boolean; collapsed?: boolean };
type Commit = { id: string; message: string; author_name: string; committed_date: string };
type Note = {
  id: number; body: string; author: { username: string }; created_at: string; system?: boolean;
  position?: { new_path: string; old_path: string; new_line?: number; old_line?: number; head_sha: string };
};
type Thread = { id: string; notes: Note[] };

function meta(m: MergeRequest): PrMeta {
  return {
    number: m.iid, title: m.title, author: m.author.username, branch: m.source_branch,
    base: m.target_branch, head_sha: m.sha, opened_at: m.created_at, updated_at: m.updated_at,
    status: m.state === 'merged' ? 'merged' : m.state === 'closed' ? 'closed' : 'open',
    additions: 0, deletions: 0, files_count: 0,
  };
}

// Context lines require both coordinates, including offsets from earlier hunks.
function coordinates(diff: string, input: CreateReviewCommentInput) {
  let old = 0, next = 0;
  for (const line of diff.split('\n')) {
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (h) {
      old = Number(h[1]);
      next = Number(h[2]);
    } else if (/^[ +\-]/.test(line)) {
      const old_line = line.startsWith('+') ? undefined : old++;
      const new_line = line.startsWith('-') ? undefined : next++;
      if ((input.side === 'LEFT' ? old_line : new_line) === input.line) return { old_line, new_line };
    }
  }
  throw new Error('The selected line is outside this GitLab diff. Refresh the merge request.');
}

class GitLabError extends Error {
  constructor(readonly status: number) { super(`GitLab API returned HTTP ${status}`); }
}

const enc = encodeURIComponent;
const project = (r: RepoRef) => '/projects/' + enc(r.owner + '/' + r.name);
const mr = (r: RepoRef, n: number) => project(r) + '/merge_requests/' + n;

export class GitLabClient implements GitProviderClient {
  constructor(private base: string, private token: string) {}

  private async request(path: string, body?: object, method = body ? 'POST' : 'GET') {
    const res = await fetch(this.base + '/api/v4' + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'PRIVATE-TOKEN': this.token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new GitLabError(res.status);
    return res;
  }

  private async json<T>(path: string, body?: object): Promise<T> {
    return (await this.request(path, body)).json() as Promise<T>;
  }

  private async pages<T>(path: string) {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const res = await this.request(path + '?per_page=100&page=' + page);
      const rows = await res.json() as T[];
      items.push(...rows);
      if (!rows.length || res.headers.get('x-next-page') === '' ||
          (!res.headers.has('x-next-page') && rows.length < 100)) return items;
    }
  }

  async currentLogin() { return (await this.json<{username: string}>('/user')).username; }

  async defaultBranch(r: RepoRef) {
    return (await this.json<{default_branch: string | null}>(project(r))).default_branch ?? 'main';
  }

  async listPullRequests(r: RepoRef) {
    const rows = await this.json<MergeRequest[]>(project(r) +
      '/merge_requests?scope=all&state=all&order_by=updated_at&sort=desc&per_page=50');
    return rows.filter(m => m.sha).map(meta);
  }

  // A shallow clone often lacks the MR head (especially for forks). Verify
  // the revision before reviewing so a new push cannot reuse cached patches.
  async reviewPatches(r: RepoRef, n: number, head: string) {
    const path = mr(r, n);
    const changes = await this.pages<Change>(path + '/diffs');
    const current = await this.json<MergeRequest>(path);
    if (current.sha !== head || current.diff_refs?.head_sha !== head) {
      throw new Error('GitLab diff has changed or is still preparing. Refresh the merge request.');
    }
    if (changes.some(c => c.too_large || (c.collapsed && !c.diff))) {
      throw new Error('GitLab omitted part of this diff. Split the merge request before reviewing.');
    }
    if (!changes.some(c => c.diff)) throw new Error('GitLab returned no reviewable text changes.');
    return changes.map(c => ({ path: c.new_path, patch: c.diff }));
  }

  async getPullRequest(r: RepoRef, n: number): Promise<PrDetail> {
    const path = mr(r,n);
    const [m, changes, commits] = await Promise.all([
      this.json<MergeRequest>(path), this.pages<Change>(path + '/diffs'), this.pages<Commit>(path + '/commits'),
    ]);
    const files = changes.map(c => ({
      path: c.new_path, patch: c.diff || null,
      additions: c.diff?.match(/^\+/gm)?.length ?? 0, deletions: c.diff?.match(/^-/gm)?.length ?? 0,
    }));
    const issue = m.description?.match(/(?:^|\s)#(\d+)\b/);
    return {
      ...meta(m), body: m.description, files, files_count: files.length,
      additions: files.reduce((total,f) => total + f.additions, 0),
      deletions: files.reduce((total,f) => total + f.deletions, 0),
      commits: commits.map(c => ({ sha: c.id, message: c.message, author: c.author_name, committed_at: c.committed_date })),
      linked_issue: issue ? await this.getIssue(r, Number(issue[1])).catch(() => undefined) : undefined,
    };
  }

  async getIssue(r: RepoRef, n: number): Promise<IssueMeta> {
    const issue = await this.json<{title: string; description: string | null; state: string}>(project(r) + '/issues/' + n);
    return { number: n, title: issue.title, body: issue.description, state: issue.state };
  }

  private comment(r: RepoRef, n: number, root: Note, note: Note, head: string): PrReviewComment {
    const p = root.position!;
    const outdated = p.head_sha !== head;
    const line = p.new_line ?? p.old_line ?? null;
    return {
      id: note.id, user: note.author.username, body: note.body, created_at: note.created_at,
      path: p.new_path || p.old_path, line: outdated ? null : line, original_line: line,
      side: p.new_line != null ? 'RIGHT' : 'LEFT', is_outdated: outdated || line == null,
      in_reply_to_id: note.id === root.id ? null : root.id,
      html_url: `${this.base}/${r.owner}/${r.name}/-/merge_requests/${n}#note_${note.id}`,
    };
  }

  async listReviewComments(r: RepoRef, n: number) {
    const [threads,m] = await Promise.all([
      this.pages<Thread>(mr(r,n) + '/discussions'), this.json<MergeRequest>(mr(r,n)),
    ]);
    return threads.flatMap(({notes}) => {
      const root = notes[0];
      if (!root?.position?.new_path) return [];
      return notes.filter(note => !note.system).map(note => this.comment(r,n,root,note,m.sha));
    });
  }

  async createReviewComment(r: RepoRef, n: number, input: CreateReviewCommentInput) {
    const path = mr(r,n) + '/discussions';
    const body = input.body;
    if (input.inReplyTo != null) {
      const thread = (await this.pages<Thread>(path)).find(t => t.notes.some(c => c.id === input.inReplyTo));
      if (!thread?.notes[0]?.position) throw new Error('GitLab discussion not found');
      const note = await this.json<Note>(path + '/' + enc(thread.id) + '/notes', { body });
      return this.comment(r,n,thread.notes[0],note,input.commitId);
    }
    const [m,changes] = await Promise.all([
      this.json<MergeRequest>(mr(r,n)), this.pages<Change>(mr(r,n) + '/diffs'),
    ]);
    const file = changes.find(f => f.new_path === input.path);
    if (!file || !m.diff_refs || m.diff_refs.head_sha !== input.commitId || m.sha !== input.commitId)
      throw new Error('Refresh the GitLab merge request before commenting.');
    const position = {
      ...m.diff_refs, position_type: 'text', old_path: file.old_path, new_path: file.new_path,
      ...coordinates(file.diff,input),
    };
    const thread = await this.json<Thread>(path, { body, position });
    const note = thread.notes[0]!;
    return this.comment(r,n,note,note,m.sha);
  }

  async postReview(r: RepoRef, n: number, review: GitHubReviewPayload) {
    const path = mr(r,n);
    const { sha } = await this.json<MergeRequest>(path);
    for (const c of review.comments ?? []) await this.createReviewComment(r,n,{ ...c, commitId: sha });
    const body = review.event === 'REQUEST_CHANGES' ? '**Changes requested**\n\n' + review.body : review.body;
    const note = await this.json<Note>(path + '/notes', { body });
    if (review.event === 'APPROVE') await this.request(path + '/approve', { sha });
    return { id: String(note.id) };
  }

  async openPullRequest(r: RepoRef, p: OpenPrPayload) {
    const m = await this.json<MergeRequest>(project(r) + '/merge_requests', {
      source_branch: p.head, target_branch: p.base, title: p.title, description: p.body,
    });
    return { url: m.web_url };
  }

  async findOpenPr(r: RepoRef, branch: string) {
    const [m] = await this.json<MergeRequest[]>(project(r) + '/merge_requests?state=opened&source_branch=' + enc(branch));
    return m ? { url: m.web_url } : null;
  }

  private async exists(path: string, method = 'GET') {
    try {
      const response = await this.request(path, undefined, method);
      await response.body?.cancel();
      return true;
    } catch (e) {
      if (e instanceof GitLabError && e.status === 404) return false;
      throw e;
    }
  }

  async commitFiles(r: RepoRef, p: CommitFilesPayload) {
    const path = project(r) + '/repository';
    const exists = await this.exists(path + '/branches/' + enc(p.branch));
    const ref = enc(exists ? p.branch : p.base);
    const actions = await Promise.all(p.files.map(async f => ({
      file_path: f.path, content: f.contents,
      action: await this.exists(path + '/files/' + enc(f.path) + '?ref=' + ref, 'HEAD') ? 'update' : 'create',
    })));
    await this.request(path + '/commits', {
      branch: p.branch, start_branch: exists ? undefined : p.base, commit_message: p.message, actions,
    });
    return { branch: p.branch };
  }
}
