export interface Commit { sha: string; author: string }
export interface GitClient {
  listCommits(repoId: string): Promise<Commit[]>;
}

export function formatSummary(commits: Commit[]): string {
  if (commits.length === 0) return "No commits";
  return `${commits.length} commits, latest by ${commits[0].author}`;
}

export async function buildDigest(git: GitClient, repoId: string): Promise<string> {
  throw new Error("NOT_IMPLEMENTED");
}
