import type { IconName } from "@devdigest/ui";
import type { BlastDegradedReason, BlastRadius } from "@devdigest/shared";
import { githubBlobUrl } from "@/lib/github-urls";

/** Every reason the server can give; each has a text in `blast.degraded.reason.*`. */
export const DEGRADED_REASONS = [
  "flag_off",
  "index_failed",
  "index_partial",
  "repo_too_large",
  "no_data",
] as const satisfies readonly BlastDegradedReason[];

/** Icon of each stat tile. */
export const STAT_ICONS = {
  symbols: "Code",
  callers: "Users",
  endpoints: "Globe",
  crons: "Clock",
} as const satisfies Record<string, IconName>;

export interface BlastStats {
  symbols: number;
  callers: number;
  endpoints: number;
  crons: number;
}

/** The four numbers above the list; the server's `summary` counts by the same rule. */
export function blastStats(blast: BlastRadius): BlastStats {
  const endpoints = new Set<string>();
  const crons = new Set<string>();
  let callers = 0;
  for (const group of blast.downstream) {
    callers += group.callers.length;
    for (const e of group.endpoints_affected) endpoints.add(e);
    for (const c of group.crons_affected) crons.add(c);
  }
  return {
    symbols: blast.changed_symbols.length,
    callers,
    endpoints: endpoints.size,
    crons: crons.size,
  };
}

/** The sha the index was built at; the PR head only when the answer has none (ripgrep fallback). */
export function linkSha(blast: BlastRadius, headSha: string): string {
  return blast.indexed_sha ?? headSha;
}

/** GitHub link to the caller's file at the line, or null when the repository name is unknown. */
export function callerHref(
  repoFullName: string | null | undefined,
  sha: string,
  caller: { file: string; line: number },
): string | null {
  return repoFullName ? githubBlobUrl(repoFullName, sha, caller.file, caller.line) : null;
}

export function isDegradedReason(reason: string | undefined): reason is BlastDegradedReason {
  return (DEGRADED_REASONS as readonly string[]).includes(reason ?? "");
}
