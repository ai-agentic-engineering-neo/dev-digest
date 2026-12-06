import { githubPrUrl } from "@/lib/github-urls";

/** GitHub PR link built from the repo name and number, or null when the repo name is unknown. */
export function priorHref(repoFullName: string | null, number: number): string | null {
  return repoFullName ? githubPrUrl(repoFullName, number) : null;
}

/** `YYYY-MM-DD` of the merge, or null when the PR was never merged (the caller shows its own label). */
export function mergedDate(mergedAt: string | null): string | null {
  return mergedAt ? mergedAt.slice(0, 10) : null;
}
