# Spec: repository digest

`buildDigest(git, repoId)` returns a one-line summary of the repository's latest commits.

- AC-1: Reads commits via `git.listCommits(repoId)` and returns `formatSummary(commits)`.
- AC-2: For a repository without commits, returns `"No commits"`.
- AC-3: If `git.listCommits` rejects, the error propagates unchanged.
