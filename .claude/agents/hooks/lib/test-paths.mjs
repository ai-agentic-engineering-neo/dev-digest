// Where the test-writer may write (decision D1) and which production files it may temporarily mutate (D2 = B).
import { matchAny } from '../../../skills/pr-self-review/scripts/lib/glob.mjs';

export const TEST_GLOBS = [
  'client/src/**/*.test.{ts,tsx}',
  'client/src/test/**',
  'server/test/**/*.{ts,tsx}',
  'server/src/**/*.test.ts',
  'reviewer-core/test/**',
  'reviewer-core/src/**/*.test.ts',
];

/** Production source the test-writer may break on purpose to see a test go red; the stop hook restores it. */
export const MUTABLE_GLOBS = ['client/src/**/*.{ts,tsx}', 'server/src/**/*.ts', 'reviewer-core/src/**/*.ts'];

export const isTestPath = (rel) => matchAny(rel, TEST_GLOBS);
export const isMutablePath = (rel) => !isTestPath(rel) && matchAny(rel, MUTABLE_GLOBS);
/** Runnable unit test files: integration tests (*.it.test.ts) need Docker and are left to the agent. */
export const isUnitTestFile = (rel) => isTestPath(rel) && /\.test\.tsx?$/.test(rel) && !/\.it\.test\.ts$/.test(rel);
