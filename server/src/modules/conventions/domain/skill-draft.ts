/** The skill made from the accepted conventions: default name, description and markdown body. */
import { compareConventions, type Convention } from './convention.js';
import { noneAccepted } from './errors.js';

export const DEFAULT_SKILL_NAME = 'repo-conventions';

const INTRO =
  'House conventions detected in this repo. Flag changes that violate any rule below and cite the offending `file:line`.';

export interface SkillDraft {
  name: string;
  description: string;
  body: string;
  conventionCount: number;
}

/** Throws `conventions_none_accepted` when nothing is accepted. */
export function buildSkillDraft(
  conventions: readonly Convention[],
  repoFullName: string,
): SkillDraft {
  const accepted = conventions.filter((c) => c.status === 'accepted').sort(compareConventions);
  if (accepted.length === 0) throw noneAccepted();

  const noun = accepted.length === 1 ? 'convention' : 'conventions';
  return {
    name: DEFAULT_SKILL_NAME,
    description: `${accepted.length} house ${noun} extracted from ${repoFullName}`,
    body: renderBody(DEFAULT_SKILL_NAME, accepted),
    conventionCount: accepted.length,
  };
}

/** One section per category, in the order of each category's strongest rule. */
function renderBody(name: string, accepted: readonly Convention[]): string {
  const byCategory = new Map<string, string[]>();
  for (const c of accepted) {
    const entries = byCategory.get(c.category) ?? [];
    entries.push(`${c.rule}\nDetected in \`${c.evidencePath}:${c.startLine}-${c.endLine}\`.`);
    byCategory.set(c.category, entries);
  }
  const sections = [...byCategory].map(
    ([category, entries]) => `## ${category}\n\n${entries.join('\n\n')}`,
  );
  return `${[`# ${name}`, INTRO, ...sections].join('\n\n')}\n`;
}
