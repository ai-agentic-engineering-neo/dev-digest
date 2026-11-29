/** Smart Diff: file roles, their display order and the path patterns behind them. */

export const ROLE_ORDER = ['core', 'tests', 'wiring', 'docs', 'boilerplate'] as const;
export type FileRole = (typeof ROLE_ORDER)[number];

/** Checked top to bottom, the first match wins; a path matching nothing is `core`. */
export const ROLE_RULES: readonly { role: FileRole; patterns: readonly RegExp[] }[] = [
  {
    role: 'boilerplate',
    patterns: [
      /\.lock$/,
      /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/,
      /(^|\/)(dist|build)\//,
      /(^|\/)__snapshots__\//,
      /\.snap$/,
      /\.generated\.[^/]+$/,
      /\.min\.js$/,
    ],
  },
  {
    role: 'tests',
    patterns: [
      /\.test\.tsx?$/,
      /\.spec\.ts$/,
      /(^|\/)(test|tests|__tests__)\//,
      /^e2e\//,
    ],
  },
  {
    role: 'wiring',
    patterns: [
      /(^|\/)index\.(ts|js)$/,
      /(^|\/)[^/]*\.config\.[^/]+$/,
      /(^|\/)tsconfig[^/]*\.json$/,
      /(^|\/)\.eslintrc[^/]*$/,
      /(^|\/)\.env[^/]*$/,
      /(^|\/)docker-compose[^/]*\.yml$/,
      /(^|\/)\.(github|claude)\//,
    ],
  },
  {
    role: 'docs',
    patterns: [
      /\.md$/,
      /(^|\/)docs\//,
      /(^|\/)(README|CHANGELOG)[^/]*$/,
      /(^|\/)LICENSE$/,
    ],
  },
];
