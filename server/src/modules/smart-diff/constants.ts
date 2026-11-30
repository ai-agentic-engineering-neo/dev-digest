import type { SmartDiffRole } from '@devdigest/shared';

/** Display order of Smart Diff groups (the response always carries all five). */
export const ROLE_ORDER = ['core', 'tests', 'wiring', 'docs', 'boilerplate'] as const satisfies readonly SmartDiffRole[];

/** Role of a file no rule matches. */
export const DEFAULT_ROLE: SmartDiffRole = 'core';

/**
 * Classifier rules in match order: the first role with a matching pattern wins.
 * Paths are repo-relative with `/` separators; case-sensitive. Glob semantics
 * as regex: a pattern without `/` matches the basename at any depth, `**\/`
 * matches at any depth, any other pattern with `/` is anchored at the repo root.
 * This is the only place the patterns live.
 */
export const ROLE_RULES: ReadonlyArray<{ role: Exclude<SmartDiffRole, 'core'>; patterns: readonly RegExp[] }> = [
  {
    role: 'boilerplate',
    patterns: [
      /(^|\/)[^/]*\.lock$/,
      /(^|\/)pnpm-lock\.yaml$/,
      /(^|\/)package-lock\.json$/,
      /(^|\/)yarn\.lock$/,
      /^dist\//,
      /^build\//,
      /(^|\/)__snapshots__\//,
      /\.snap$/,
      /(^|\/)[^/]+\.generated\.[^/]+$/,
      /\.min\.js$/,
    ],
  },
  {
    role: 'tests',
    patterns: [
      /\.test\.tsx?$/,
      /\.it\.test\.ts$/,
      /\.spec\.ts$/,
      /(^|\/)test\//,
      /(^|\/)tests\//,
      /(^|\/)__tests__\//,
      /^e2e\//,
    ],
  },
  {
    role: 'wiring',
    patterns: [
      /(^|\/)index\.(ts|js)$/,
      /(^|\/)[^/]+\.config\.[^/]+$/,
      /(^|\/)tsconfig[^/]*\.json$/,
      /(^|\/)\.eslintrc[^/]*$/,
      /(^|\/)\.env[^/]*$/,
      /(^|\/)docker-compose[^/]*\.yml$/,
      /^\.github\//,
      /^\.claude\//,
    ],
  },
  {
    role: 'docs',
    patterns: [/\.md$/, /^docs\//, /(^|\/)README[^/]*$/, /(^|\/)CHANGELOG[^/]*$/, /(^|\/)LICENSE$/],
  },
];
