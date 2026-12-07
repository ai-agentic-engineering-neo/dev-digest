import type { SmartDiffRole } from '@devdigest/shared';

/**
 * classifyFile — assigns a SmartDiffRole to a file path using
 * first-match ordered rules:
 *   boilerplate → tests → wiring → docs → core
 *
 * No external dependencies — hand-written pattern matching only.
 */

/** Extract just the filename (last segment) from a path. */
function basename(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? path : path.slice(idx + 1);
}

/** True when the path starts with the given prefix (normalized, no leading slash). */
function startsWith(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + '/');
}

/** True when the path contains the given segment anywhere. */
function containsSegment(path: string, segment: string): boolean {
  return (
    path === segment ||
    path.startsWith(segment + '/') ||
    path.includes('/' + segment + '/') ||
    path.endsWith('/' + segment)
  );
}

/**
 * 1. boilerplate
 *   - *.lock (pnpm-lock.yaml, package-lock.json, yarn.lock, any *.lock)
 *   - paths starting with dist/ or build/
 *   - paths containing /__snapshots__/ or ending in .snap
 *   - paths containing .generated.
 *   - paths ending in .min.js
 */
function isBoilerplate(path: string, name: string): boolean {
  if (name.endsWith('.lock')) return true;
  if (name === 'pnpm-lock.yaml' || name === 'package-lock.json' || name === 'yarn.lock') return true;
  if (startsWith(path, 'dist') || startsWith(path, 'build')) return true;
  if (containsSegment(path, '__snapshots__')) return true;
  if (name.endsWith('.snap') || path.endsWith('.snap')) return true;
  if (path.includes('.generated.')) return true;
  if (name.endsWith('.min.js')) return true;
  return false;
}

/**
 * 2. tests
 *   - ending in .test.ts, .test.tsx, .it.test.ts, .spec.ts
 *   - paths containing /test/, /tests/, /__tests__/
 *   - paths starting with e2e/
 */
function isTests(path: string, name: string): boolean {
  if (startsWith(path, 'e2e')) return true;
  if (
    name.endsWith('.test.ts') ||
    name.endsWith('.test.tsx') ||
    name.endsWith('.spec.ts') ||
    name.endsWith('.spec.tsx')
  ) return true;
  if (containsSegment(path, 'test')) return true;
  if (containsSegment(path, 'tests')) return true;
  if (containsSegment(path, '__tests__')) return true;
  return false;
}

/**
 * 3. wiring
 *   - filename is exactly index.ts or index.js
 *   - containing .config.
 *   - matching tsconfig*.json
 *   - starting with .eslintrc
 *   - starting with .env
 *   - matching docker-compose*.yml
 *   - paths starting with .github/ or .claude/
 */
function isWiring(path: string, name: string): boolean {
  if (name === 'index.ts' || name === 'index.js') return true;
  if (name.includes('.config.')) return true;
  if (/^tsconfig.*\.json$/.test(name)) return true;
  if (name.startsWith('.eslintrc')) return true;
  if (name.startsWith('.env')) return true;
  if (/^docker-compose.*\.yml$/.test(name)) return true;
  if (startsWith(path, '.github')) return true;
  if (startsWith(path, '.claude')) return true;
  return false;
}

/**
 * 4. docs
 *   - ending in .md
 *   - paths starting with docs/
 *   - filename starting with README, CHANGELOG, LICENSE
 */
function isDocs(path: string, name: string): boolean {
  if (name.endsWith('.md')) return true;
  if (startsWith(path, 'docs')) return true;
  if (name.startsWith('README') || name.startsWith('CHANGELOG') || name.startsWith('LICENSE')) return true;
  return false;
}

/**
 * Classify a file path into a SmartDiffRole.
 * Rules are applied in first-match order:
 *   boilerplate → tests → wiring → docs → core
 */
export function classifyFile(path: string): SmartDiffRole {
  const name = basename(path);

  if (isBoilerplate(path, name)) return 'boilerplate';
  if (isTests(path, name)) return 'tests';
  if (isWiring(path, name)) return 'wiring';
  if (isDocs(path, name)) return 'docs';
  return 'core';
}
