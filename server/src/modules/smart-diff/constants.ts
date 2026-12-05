import type { SmartDiffRole } from '@devdigest/shared';

/**
 * One classifier rule: a role and the glob patterns that select it.
 *
 * Pattern semantics (as in `.gitignore`; case-sensitive; `/` separators):
 * - a pattern without `/` matches the BASENAME at any depth; `*` is any run of
 *   characters, possibly empty (`*.config.*` needs `.config.` in the basename);
 * - `<dir>/**` is anchored at the repo root (`path` starts with `<dir>/`);
 * - `**\/<dir>/**` matches a whole directory SEGMENT anywhere, the first one
 *   included; the last segment (the basename) is never a directory segment.
 */
export interface RoleRule {
  role: SmartDiffRole;
  patterns: readonly string[];
}

/**
 * The rules in CHECK ORDER: the first rule with a matching pattern wins, so a
 * lock file under `e2e/` is boilerplate and a `.claude/**` markdown is wiring.
 * Anything no rule matches is `FALLBACK_ROLE`.
 */
export const ROLE_RULES: readonly RoleRule[] = [
  {
    role: 'boilerplate',
    patterns: [
      '*.lock',
      'pnpm-lock.yaml',
      'package-lock.json',
      'yarn.lock',
      'dist/**',
      'build/**',
      '**/__snapshots__/**',
      '*.snap',
      '*.generated.*',
      '*.min.js',
    ],
  },
  {
    role: 'tests',
    patterns: [
      '*.test.ts',
      '*.test.tsx',
      '*.it.test.ts',
      '*.spec.ts',
      '**/test/**',
      '**/tests/**',
      '**/__tests__/**',
      'e2e/**',
    ],
  },
  {
    role: 'wiring',
    patterns: [
      'index.ts',
      'index.js',
      '*.config.*',
      'tsconfig*.json',
      '.eslintrc*',
      '.env*',
      'docker-compose*.yml',
      '.github/**',
      '.claude/**',
    ],
  },
  {
    role: 'docs',
    patterns: ['*.md', 'docs/**', 'README*', 'CHANGELOG*', 'LICENSE'],
  },
];

/** The role of a file no rule matches. */
export const FALLBACK_ROLE: SmartDiffRole = 'core';

/** The order the five groups are returned in (and shown). Empty groups stay. */
export const ROLE_DISPLAY_ORDER: readonly SmartDiffRole[] = ['core', 'tests', 'wiring', 'docs', 'boilerplate'];
