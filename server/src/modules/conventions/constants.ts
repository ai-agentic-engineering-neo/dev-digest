import type { ConventionSource } from '@devdigest/shared';

/** Max representative file paths taken from the repo-intel index. */
export const CONVENTION_SAMPLES_N = 12;

/** Max convention files whose content is returned. */
export const MAX_CONVENTION_FILES = 20;

/** Files bigger than this are never read; they are only listed in `omitted_files`. */
export const MAX_CONVENTION_FILE_BYTES = 65_536;

/** Max characters of one file's content (longer content is cut and flagged `truncated`). */
export const MAX_FILE_CHARS = 6_000;

/** Max characters of all returned file contents together. */
export const MAX_TOTAL_CHARS = 20_000;

/** Git glob pathspecs (`*` does not cross `/`) of convention files, in priority order. */
export const CONVENTION_PATTERNS: ReadonlyArray<{
  source: ConventionSource;
  patterns: readonly string[];
}> = [
  {
    source: 'agent_instructions',
    patterns: ['CLAUDE.md', 'AGENTS.md', '*/CLAUDE.md', '*/AGENTS.md', '.github/copilot-instructions.md'],
  },
  { source: 'skill', patterns: ['.claude/skills/*/SKILL.md'] },
  {
    source: 'contributing',
    patterns: ['CONTRIBUTING*', '.github/CONTRIBUTING*', 'docs/CONTRIBUTING*'],
  },
  {
    source: 'lint_config',
    patterns: [
      '.editorconfig',
      '.eslintrc*',
      'eslint.config.*',
      '.prettierrc*',
      'prettier.config.*',
      'biome.json',
      'biome.jsonc',
      '.stylelintrc*',
      'ruff.toml',
      '.ruff.toml',
      '.rubocop.yml',
      '.golangci.yml',
      '.golangci.yaml',
      'rustfmt.toml',
      '.clang-format',
    ],
  },
];
