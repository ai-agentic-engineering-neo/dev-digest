import type { SmartDiffRole } from '@devdigest/shared';

/** Paths longer than this are truncated before matching (bounded work per file). */
export const MAX_PATH_CHARS = 1024;

/** Order in which the groups are shown to the user. */
export const DISPLAY_ORDER: readonly SmartDiffRole[] = ['core', 'tests', 'wiring', 'docs', 'boilerplate'];

// All rules are plain string checks on a lower-cased, normalised path
// (no regexes, so there is no backtracking to abuse).

export const BOILERPLATE_BASENAMES: ReadonlySet<string> = new Set([
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
]);
export const BOILERPLATE_DIRS: ReadonlySet<string> = new Set(['dist', 'build', '__snapshots__']);

export const TEST_SUFFIXES: readonly string[] = ['.test.ts', '.test.tsx', '.it.test.ts', '.spec.ts'];
export const TEST_DIRS: ReadonlySet<string> = new Set(['test', 'tests', '__tests__', 'e2e']);

export const WIRING_BASENAMES: ReadonlySet<string> = new Set(['index.ts', 'index.js']);
export const WIRING_DIRS: ReadonlySet<string> = new Set(['.github', '.claude']);

export const DOCS_DIRS: ReadonlySet<string> = new Set(['docs']);
export const DOCS_BASENAME_PREFIXES: readonly string[] = ['readme', 'changelog'];
