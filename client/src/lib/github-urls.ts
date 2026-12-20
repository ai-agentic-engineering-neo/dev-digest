const HOST = "https://github.com";

/** Encode a repo-relative path for a URL while keeping "/" separators. */
function encPath(file: string): string {
  return file
    .split("/")
    .map(encodeURIComponent)
    .join("/");
}

/** GitHub owner/name or an absolute GitLab project URL, including its installation prefix. */
export function githubPrUrl(repoFullName: string, number: number): string {
  if (repoFullName.startsWith("https://")) return repoFullName + "/-/merge_requests/" + number;
  return `${HOST}/${repoFullName}/pull/${number}`;
}

/**
 * https://github.com/{owner}/{repo}/blob/{sha}/{file}#L{start}[-L{end}]
 * `sha` pins the link to the PR's head so line numbers stay accurate.
 */
export function githubBlobUrl(
  repoFullName: string,
  sha: string,
  file: string,
  startLine?: number,
  endLine?: number,
): string {
  const gitlab = repoFullName.startsWith("https://");
  let url = gitlab ? repoFullName + "/-/blob/" + sha + "/" + encPath(file) : `${HOST}/${repoFullName}/blob/${sha}/${encPath(file)}`;
  if (startLine != null) {
    url += `#L${startLine}`;
    if (endLine != null && endLine !== startLine) url += gitlab ? "-" + endLine : `-L${endLine}`;
  }
  return url;
}
