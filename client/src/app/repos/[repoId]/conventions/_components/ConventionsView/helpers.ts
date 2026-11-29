/* helpers.ts — pure helpers for ConventionsView: counts, a stable sort, and
   buildSkillDraft (merges the accepted candidates into a skill draft body for
   CreateSkillFromConventionsModal). Spec: client/specs/2026-11-28-conventions-ui.md. */
import type { ConventionCandidate, ConventionStatus } from "@devdigest/shared";
import type { SkillFormValues } from "@/app/skills/_components/SkillFormFields";

/** Compact relative time for the scan-meta subtitle (e.g. "3h", "2d") — same
 *  shape as pulls/helpers.ts's relativeTime; duplicated locally since that one
 *  isn't exported outside the pulls route. */
export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "—";
  const m = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

export function totalCount(candidates: ConventionCandidate[]): number {
  return candidates.length;
}

export function acceptedCount(candidates: ConventionCandidate[]): number {
  return candidates.filter((c) => c.status === "accepted").length;
}

const STATUS_RANK: Record<ConventionStatus, number> = { pending: 0, accepted: 1, rejected: 2 };

/** Stable order (pending → accepted → rejected, confidence desc within a status) so the
 *  list doesn't reshuffle on every accept/reject. */
export function sortConventions(candidates: ConventionCandidate[]): ConventionCandidate[] {
  return candidates
    .map((c, index) => ({ c, index }))
    .sort((a, b) => {
      const byStatus = STATUS_RANK[a.c.status] - STATUS_RANK[b.c.status];
      if (byStatus !== 0) return byStatus;
      const byConfidence = b.c.confidence - a.c.confidence;
      if (byConfidence !== 0) return byConfidence;
      return a.index - b.index; // stable tie-break
    })
    .map(({ c }) => c);
}

/** CommonMark-compliant dynamic code fence: one more backtick than the
 *  longest run of backticks found inside `content` (minimum 3), so a snippet
 *  containing its own ``` fence doesn't break out of ours (review M3). */
function fenceFor(content: string): string {
  const runs = content.match(/`+/g) ?? [];
  const longest = runs.reduce((max, run) => Math.max(max, run.length), 0);
  return '`'.repeat(Math.max(3, longest + 1));
}

/** lowercase, kebab-case, ASCII-only; always starts with an alnum char so the
 *  result can satisfy SKILL_NAME_RE (`^[a-z0-9][a-z0-9-]{1,63}$`). */
function slugify(text: string, maxLen = 64): string {
  const slug = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (slug || "skill").slice(0, maxLen).replace(/-+$/, "") || "skill";
}

export interface SkillDraftResult {
  draft: SkillFormValues;
  evidence_files: string[];
}

/** Merge the accepted candidates into one skill draft: name/description/body
 *  for SkillFormValues, plus evidence_files ("path:a-b" per rule) for the
 *  create-skill submit payload. */
export function buildSkillDraft(repoName: string, accepted: ConventionCandidate[]): SkillDraftResult {
  const name = slugify(`${repoName}-conventions`);
  const description = `${accepted.length} house conventions extracted from ${repoName}`;

  const lines: string[] = [
    `# Conventions extracted from ${repoName}`,
    "",
    "When applying this skill, cite the evidence as `path:start-end` for every rule you rely on.",
  ];

  const evidence_files: string[] = [];
  for (const c of accepted) {
    const range = `${c.evidence_path}:${c.evidence_start_line}-${c.evidence_end_line}`;
    evidence_files.push(range);
    const fence = fenceFor(c.evidence_snippet);
    lines.push(
      "",
      `## ${slugify(c.rule, 60)}`,
      "",
      c.rule,
      "",
      `Detected in \`${range}\`:`,
      "",
      fence,
      c.evidence_snippet,
      fence,
    );
  }

  const body = lines.join("\n").trimEnd() + "\n";

  return {
    draft: { name, description, type: "convention", body },
    evidence_files,
  };
}
