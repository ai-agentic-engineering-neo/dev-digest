/* Pure rules of the Smart Diff tab (plan §2 definitions). The UI derives every
   finding indicator from `usePrReviews` data — it never reads `finding_lines` (AD1). */
import { parsePatch } from "@/components/diff-viewer";
import type { FindingRecord, ReviewRecord, SmartDiffGroup, SmartDiffRole } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import { SEVERITY_RANK } from "./constants";

/** Rendered revision is provable: the smart-diff's revision equals the PR head. */
export function revisionMatches(
  smartDiffHeadSha: string | null | undefined,
  prHeadSha: string | null | undefined,
): boolean {
  return smartDiffHeadSha != null && prHeadSha != null && smartDiffHeadSha === prHeadSha;
}

const NULL_AGENT_BUCKET = "\u0000null-agent";

/** Latest `kind==='review'` per agent (created_at desc, id desc) — the server's rule. */
function latestReviewPerAgent(reviews: readonly ReviewRecord[]): ReviewRecord[] {
  const latest = new Map<string, ReviewRecord>();
  for (const r of reviews) {
    if (r.kind !== "review") continue;
    // Postgres `DISTINCT ON (agent_id)` treats every NULL agent as ONE bucket — mirror that.
    const bucket = r.agent_id ?? NULL_AGENT_BUCKET;
    const cur = latest.get(bucket);
    if (!cur || r.created_at > cur.created_at || (r.created_at === cur.created_at && r.id > cur.id)) {
      latest.set(bucket, r);
    }
  }
  return [...latest.values()];
}

/**
 * Relevant findings: latest review per agent picked BEFORE the SHA filter, then
 * `head_sha === renderedHeadSha` (NULL / mismatch → that agent contributes nothing),
 * restricted to files of this PR.
 */
export function selectRelevantFindings(
  reviews: readonly ReviewRecord[] | undefined,
  renderedHeadSha: string | null | undefined,
  filePaths: ReadonlySet<string>,
): FindingRecord[] {
  if (!reviews || renderedHeadSha == null) return [];
  return latestReviewPerAgent(reviews)
    .filter((r) => r.head_sha != null && r.head_sha === renderedHeadSha)
    .flatMap((r) => r.findings)
    .filter((f) => filePaths.has(f.file));
}

export const isOpenFinding = (f: FindingRecord): boolean => !f.accepted_at && !f.dismissed_at;
export const isVisibleInline = (f: FindingRecord): boolean => !f.dismissed_at;

/** Paths with at least one open finding (file dot + group counter predicate). */
export function openFindingPaths(findings: readonly FindingRecord[]): Set<string> {
  return new Set(findings.filter(isOpenFinding).map((f) => f.file));
}

/** Distinct files with ≥1 open finding, per group role. */
export function openFilesByGroup(
  groups: readonly JoinedGroup[],
  findings: readonly FindingRecord[],
): Record<SmartDiffRole, number> {
  const open = openFindingPaths(findings);
  const out = { core: 0, tests: 0, wiring: 0, docs: 0, boilerplate: 0 } as Record<SmartDiffRole, number>;
  for (const g of groups) out[g.role] = g.files.filter((f) => open.has(f.path)).length;
  return out;
}

export interface JoinedGroup {
  role: SmartDiffRole;
  files: PrFile[];
}

/** Server groups joined with the PR's files (patches); unknown paths fall into core. */
export function joinGroups(groups: readonly SmartDiffGroup[], files: readonly PrFile[]): JoinedGroup[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const placed = new Set<string>();
  const out: JoinedGroup[] = groups.map((g) => ({
    role: g.role,
    files: g.files.flatMap((sf) => {
      const f = byPath.get(sf.path);
      if (!f || placed.has(f.path)) return [];
      placed.add(f.path);
      return [f];
    }),
  }));
  const orphans = files.filter((f) => !placed.has(f.path));
  if (orphans.length > 0) {
    const core = out.find((g) => g.role === "core");
    if (core) core.files.push(...orphans);
    else out.unshift({ role: "core", files: orphans });
  }
  return out;
}

export interface FindingIndex {
  /** new-side line number → findings anchored on that rendered row */
  byLine: Map<number, FindingRecord[]>;
  /** findings whose start_line is not a rendered new-side line */
  unmatched: FindingRecord[];
}

/** Anchor a file's visible findings to rendered rows (add/ctx new side only), else end of file. */
export function buildFindingIndex(findings: readonly FindingRecord[], file: PrFile): FindingIndex {
  const rendered = new Set<number>();
  for (const ln of parsePatch(file.patch)) {
    if ((ln.kind === "add" || ln.kind === "ctx") && ln.newNo != null) rendered.add(ln.newNo);
  }
  const byLine = new Map<number, FindingRecord[]>();
  const unmatched: FindingRecord[] = [];
  for (const f of findings) {
    if (f.file !== file.path) continue;
    if (rendered.has(f.start_line)) byLine.set(f.start_line, [...(byLine.get(f.start_line) ?? []), f]);
    else unmatched.push(f);
  }
  return { byLine, unmatched };
}

/** Most severe finding of a list (stripe colour). */
export function topSeverity(findings: readonly FindingRecord[]): FindingRecord["severity"] | undefined {
  let best: FindingRecord["severity"] | undefined;
  for (const f of findings) {
    if (!best || (SEVERITY_RANK[f.severity] ?? 99) < (SEVERITY_RANK[best] ?? 99)) best = f.severity;
  }
  return best;
}

const tokensOf = (r: ReviewRecord): number => (r.tokens_in ?? 0) + (r.tokens_out ?? 0);

export interface TokenBaseline {
  /** Review ids that already existed when the tab first loaded (cached results). */
  ids: ReadonlySet<string>;
  /** Tokens of the latest review per agent at that moment ("built on … from last review"). */
  built: number;
}

/** Snapshot of the reviews present at first load: switching order never spends tokens. */
export function tokenBaseline(reviews: readonly ReviewRecord[]): TokenBaseline {
  return {
    ids: new Set(reviews.map((r) => r.id)),
    built: latestReviewPerAgent(reviews).reduce((n, r) => n + tokensOf(r), 0),
  };
}

/** Tokens spent by reviews that appeared after the baseline (a new agent run / commit re-run). */
export function newTokensSince(baseline: TokenBaseline, reviews: readonly ReviewRecord[]): number {
  return reviews.filter((r) => !baseline.ids.has(r.id)).reduce((n, r) => n + tokensOf(r), 0);
}

export interface BriefDeepLink {
  file: string | null;
  line: number | null;
  lineHonoured: boolean;
  notice: "lineStale" | "fileNotInDiff" | null;
}

const SHA_RE = /^[0-9a-f]{7,40}$/;
const LINE_RE = /^[0-9]{1,7}$/;
const MAX_LINE = 1_000_000;

/**
 * Brief deep link params (`file`, `line`, `sha`) — all untrusted. `file` must be a current PR path;
 * `line` is honoured only when `sha` is well-formed and equals BOTH the PR head and the loaded diff
 * revision (R12), otherwise the link degrades to file-level (`lineStale`).
 */
export function parseBriefDeepLink(
  params: URLSearchParams,
  paths: ReadonlySet<string>,
  headSha: string | null,
  diffSha: string | null,
): BriefDeepLink {
  const rawFile = params.get("file");
  if (rawFile === null || rawFile === "") return { file: null, line: null, lineHonoured: false, notice: null };
  if (!paths.has(rawFile)) return { file: null, line: null, lineHonoured: false, notice: "fileNotInDiff" };
  const rawLine = params.get("line");
  const n = rawLine !== null && LINE_RE.test(rawLine) ? Number(rawLine) : NaN;
  const line = n >= 1 && n <= MAX_LINE ? n : null;
  if (line === null) return { file: rawFile, line: null, lineHonoured: false, notice: null };
  const sha = params.get("sha");
  const honoured = sha !== null && SHA_RE.test(sha) && sha === headSha && sha === diffSha;
  return { file: rawFile, line, lineHonoured: honoured, notice: honoured ? null : "lineStale" };
}
