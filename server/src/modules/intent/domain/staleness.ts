import type { ChangedFile, LinkedResult, PullInputs } from './intent.js';

/**
 * Canonical strings the intent hashes are taken of. Bump the version when the
 * system prompt, the budgets or the answer handling change: review runs then
 * recompute. It is not a PR change, so it never marks an intent stale.
 */
export const INTENT_PROMPT_VERSION = 1;

type PrOwnInputs = Pick<PullInputs, 'headSha' | 'title' | 'body' | 'branch'>;

/** The PR's own inputs (`pr_hash`). */
export function canonicalPrInputs(pull: PrOwnInputs): string {
  return JSON.stringify([pull.headSha, pull.title, pull.body ?? '', pull.branch]);
}

/** Everything known before any GitHub call (`base_hash`). */
export function canonicalBaseInputs(input: {
  pull: PrOwnInputs & Pick<PullInputs, 'commits'>;
  files: readonly ChangedFile[];
  provider: string;
  model: string;
  promptVersion?: number;
}): string {
  return JSON.stringify([
    canonicalPrInputs(input.pull),
    input.pull.commits,
    input.files.map((f) => [f.path, f.additions, f.deletions, f.patch]),
    input.provider,
    input.model,
    input.promptVersion ?? INTENT_PROMPT_VERSION,
  ]);
}

/** All inputs, linked content included (`input_hash`). */
export function canonicalInputs(base: string, linked: readonly LinkedResult[]): string {
  return JSON.stringify([base, linked.map((l) => [l.kind, l.ref, l.status, l.text])]);
}

/**
 * Whether GitHub cannot be relied on right now compared with the stored intent:
 * every read made failed, or something that was read then cannot be read now.
 * Both would only produce a poorer intent from unchanged inputs. Any answer
 * (not found, too large, unsupported) is not a failure.
 */
export function isGitHubUnreachable(
  linked: readonly LinkedResult[],
  stored: readonly { ref: string | null; status: string }[],
): boolean {
  const attempted = linked.filter((l) => !l.notRead && l.status !== 'not_fetched');
  const lost = attempted.filter((l) => l.status === 'unavailable');
  if (lost.length === 0) return false;
  if (lost.length === attempted.length) return true;
  return lost.some((l) =>
    stored.some((s) => s.status === 'used' && sameTarget(s.ref, l.ref)),
  );
}

/** Compares source names without the `@ref` suffix of a document. */
function sameTarget(a: string | null, b: string): boolean {
  const bare = (ref: string) => ref.replace(/@[^@/]*$/, '');
  return a !== null && bare(a) === bare(b);
}
