import type { GitHubClient } from '@devdigest/shared';
import type { FetchedSource, LinkContext, LinkedSourceFetcher } from '../application/ports.js';
import type { RepoCoords } from '../domain/intent.js';
import { docRef, issueRef, isSameRepo, type DocLink, type IssueLink } from '../domain/links.js';

type Failure = 'not_fetched' | 'not_found' | 'unavailable' | 'too_large' | 'unsupported';

const missing = (ref: string, status: Failure): FetchedSource => ({ ref, status, text: '' });

function used(ref: string, text: string): FetchedSource {
  return text.trim() ? { ref, status: 'used', text } : { ref, status: 'empty', text: '' };
}

/** Adapter errors are read by shape: a file problem marker, an HTTP status, else unreachable. */
function failureOf(err: unknown): Failure {
  const { fileProblem, status } = (err ?? {}) as { fileProblem?: unknown; status?: unknown };
  if (fileProblem === 'too_large' || fileProblem === 'unsupported') return fileProblem;
  return status === 404 || status === 410 ? 'not_found' : 'unavailable';
}

export class GithubLinkedSourceFetcher implements LinkedSourceFetcher {
  /** `github` rejects with `config_error` when there is no token. */
  constructor(private readonly github: () => Promise<GitHubClient>) {}

  async fetchIssue(pr: LinkContext, link: IssueLink): Promise<FetchedSource> {
    const ref = issueRef(link, pr.repo);
    try {
      const github = await this.github();
      if (!(await this.mayRead(github, pr.repo, link.repo))) return missing(ref, 'not_fetched');
      const issue = await github.getIssue(link.repo, link.number);
      return used(ref, [issue.title, issue.body ?? ''].join('\n\n').trim());
    } catch (err) {
      return missing(ref, failureOf(err));
    }
  }

  /**
   * A file of the PR repository is read at the head commit and, when it is not
   * there, at the ref of the link. Another repository only has the link's ref.
   */
  async fetchDoc(pr: LinkContext, link: DocLink): Promise<FetchedSource> {
    const refs = isSameRepo(link.repo, pr.repo)
      ? [...new Set([pr.headSha, ...(link.ref ? [link.ref] : [])])]
      : [link.ref ?? 'HEAD'];
    let ref = refs[0]!;
    const name = () => docRef(link.repo, link.path, ref, pr.repo);
    try {
      const github = await this.github();
      if (!(await this.mayRead(github, pr.repo, link.repo))) return missing(name(), 'not_fetched');
      for (ref of refs) {
        const file = await github.getFileAtRef(link.repo, link.path, ref);
        if (file) return used(name(), file.content);
      }
      return missing(name(), 'not_found');
    } catch (err) {
      return missing(name(), failureOf(err));
    }
  }

  /**
   * A public PR repository must not pull a private repository of its owner into
   * the prompt. A failed check throws and the source counts as unavailable.
   */
  private async mayRead(github: GitHubClient, pr: RepoCoords, target: RepoCoords): Promise<boolean> {
    if (isSameRepo(pr, target)) return true;
    try {
      if (!(await github.isRepoPublic(pr))) return true;
      return await github.isRepoPublic(target);
    } catch {
      // Even a 404 here means the check could not be made.
      throw new Error('Repository visibility is unknown');
    }
  }
}
