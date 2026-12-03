import type { ConventionCandidate } from '@devdigest/shared';
import type { ConventionRow } from './repository.js';

/** Default name used to prefill the Create-Skill modal. */
export const DEFAULT_SKILL_NAME = 'repo-conventions';

/** The common variants of linter / tsconfig / prettier configs we try to pull in. */
export const CONFIG_FILES = [
  '.eslintrc',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.eslintrc.json',
  '.eslintrc.yml',
  '.eslintrc.yaml',
  'eslint.config.js',
  'eslint.config.cjs',
  'eslint.config.mjs',
  'eslint.config.ts',
  'tsconfig.json',
  'tsconfig.base.json',
  '.prettierrc',
  '.prettierrc.js',
  '.prettierrc.cjs',
  '.prettierrc.json',
  'prettier.config.js',
  'prettier.config.cjs',
];

/** Lowercase + collapse whitespace so paraphrases of the same rule dedup. */
export function normalizeRule(rule: string): string {
  return rule.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Normalize a snippet for substring comparison (CRLF → LF, trim trailing ws per line). */
export function normalizeSnippet(s: string): string {
  return s
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .join('\n');
}

/**
 * Find a verbatim snippet inside a file (after whitespace normalization) and
 * return the 1-based line range it occupies. Returns null when the snippet
 * isn't present — the candidate should then be dropped (grounding gate).
 */
export function findSnippetRange(
  fileContent: string,
  snippet: string,
): { startLine: number; endLine: number } | null {
  const file = normalizeSnippet(fileContent);
  const needle = normalizeSnippet(snippet).trim();
  if (!needle) return null;
  const idx = file.indexOf(needle);
  if (idx === -1) return null;
  const startLine = file.slice(0, idx).split('\n').length;
  const snippetLines = needle.split('\n').length;
  return { startLine, endLine: startLine + snippetLines - 1 };
}

export function toConventionDto(row: ConventionRow): ConventionCandidate {
  return {
    id: row.id,
    rule: row.rule,
    evidence_path: row.evidencePath ?? '',
    evidence_snippet: row.evidenceSnippet ?? '',
    start_line: row.startLine ?? 0,
    end_line: row.endLine ?? 0,
    confidence: row.confidence ?? 0,
    accepted: row.accepted,
  };
}

/** Build the default description used to prefill the Create-Skill modal. */
export function defaultSkillDescription(repoFullName: string): string {
  return `Apply when reviewing code in ${repoFullName}: enforce these team conventions.`;
}

/** Markdown body for the Create-Skill modal, built from the accepted rules. */
export function assembleSkillBody(accepted: ConventionCandidate[]): string {
  if (accepted.length === 0) return '# Team conventions\n\n_No accepted conventions yet._';
  const lines = accepted.map((c) => `- ${c.rule} (evidence: ${c.evidence_path})`);
  return `# Team conventions\n\n${lines.join('\n')}\n`;
}
