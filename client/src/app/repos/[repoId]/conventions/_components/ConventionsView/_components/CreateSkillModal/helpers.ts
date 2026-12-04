import type { ConventionCandidate } from "@devdigest/shared";
import { SKILL_DESCRIPTION_MAX, toSkillName, type SkillFormState } from "@/lib/skills";

/** Translated pieces of the draft (the builder itself stays pure and locale-free). */
export interface DraftText {
  description: (count: number, repo: string) => string;
  intro: (repo: string) => string;
  detectedIn: (path: string) => string;
}

const SLUG_MAX = 48;

/** Heading handle for one rule: kebab-case, short enough to scan. */
export function ruleSlug(rule: string): string {
  const full = toSkillName(rule);
  if (full.length <= SLUG_MAX) return full || "rule";
  // Cut at the last word boundary so a heading never ends mid-word.
  const cut = full.slice(0, SLUG_MAX + 1);
  const boundary = cut.lastIndexOf("-");
  return (boundary > 0 ? cut.slice(0, boundary) : full.slice(0, SLUG_MAX)) || "rule";
}

/** A fence longer than any backtick run in the snippet, so the code can't close it. */
function fenceFor(snippet: string): string {
  const longest = Math.max(0, ...(snippet.match(/`+/g) ?? []).map((m) => m.length));
  return "`".repeat(Math.max(3, longest + 1));
}

/**
 * The skill prefilled from the accepted conventions: `<repo>-conventions`,
 * type `convention`, and a markdown body with one section per rule plus its
 * evidence. Everything stays editable in the modal before saving.
 */
export function buildSkillDraft(
  repoName: string,
  accepted: readonly ConventionCandidate[],
  text: DraftText,
): SkillFormState {
  const name = toSkillName(`${repoName}-conventions`);
  const sections = accepted.map((c) => {
    const fence = fenceFor(c.evidence_snippet);
    return [
      `## ${ruleSlug(c.rule)}`,
      c.rule,
      "",
      text.detectedIn(c.evidence_path),
      fence,
      c.evidence_snippet,
      fence,
    ].join("\n");
  });
  return {
    name,
    description: text.description(accepted.length, repoName).slice(0, SKILL_DESCRIPTION_MAX),
    type: "convention",
    enabled: true,
    body: [`# ${name}`, "", text.intro(repoName), "", sections.join("\n\n")].join("\n").trimEnd() + "\n",
  };
}
