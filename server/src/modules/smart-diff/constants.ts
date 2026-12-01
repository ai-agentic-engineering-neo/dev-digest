import type { SmartDiffRole } from '@devdigest/shared';

/** Display order of Smart Diff groups (R1). */
export const SMART_DIFF_ROLE_ORDER: readonly SmartDiffRole[] = ['core', 'tests', 'wiring', 'docs', 'boilerplate'];

export interface RoleRule {
  role: SmartDiffRole;
  patterns: readonly RegExp[];
}

/**
 * Path rules in match order (D1): the first rule with a matching pattern wins,
 * anything unmatched is `core`. No glob library, so each glob is an anchored,
 * linear regex: a glob without `/` matches the basename at any depth
 * (`(^|\/)…$`), `x/**` is anchored at the repo root, `**\/x/**` matches the
 * segment anywhere.
 */
export const ROLE_RULES: readonly RoleRule[] = [
  {
    role: 'boilerplate',
    patterns: [
      /(^|\/)[^/]*\.lock$/, // *.lock (yarn.lock, Cargo.lock, …)
      /(^|\/)pnpm-lock\.yaml$/,
      /(^|\/)package-lock\.json$/,
      /^dist\//,
      /^build\//,
      /(^|\/)__snapshots__\//,
      /\.snap$/,
      /(^|\/)[^/]*\.generated\.[^/]+$/,
      /\.min\.js$/,
    ],
  },
  {
    role: 'tests',
    patterns: [
      /\.test\.tsx?$/, // also *.it.test.ts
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
      /(^|\/)index\.[jt]s$/,
      /(^|\/)[^/]*\.config\.[^/]+$/,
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
    patterns: [
      /\.md$/,
      /^docs\//,
      /(^|\/)README[^/]*$/,
      /(^|\/)CHANGELOG[^/]*$/,
      /(^|\/)LICENSE$/,
    ],
  },
];
