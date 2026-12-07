/**
 * Scope filter — post-grounding pass that drops findings matching
 * `intent.out_of_scope_paths` globs, except for critical/blocker findings
 * which are kept and tagged `out_of_scope: true` (one per file).
 *
 * Contract:
 *  - If intent is undefined OR out_of_scope_paths is empty → passthrough
 *  - Critical/blocker findings on out-of-scope files → kept, tagged, deduped to 1 per file
 *  - Non-critical out-of-scope findings → dropped; file added to dropped_files
 *  - Every drop is logged to trace.dropped_files (REQ-15 red-flag invariant)
 */
import type { Finding, Intent, ScopeFilterTrace } from '@devdigest/shared';
import type { RunLogger } from '../../platform/run-logger.js';

/** Severities that MUST be kept even when out-of-scope. */
const CRITICAL_SEVERITIES = new Set(['CRITICAL']);
// 'blocker' is not in the current Severity enum, so we match by prefix too
const isCriticalOrBlocker = (severity: string): boolean =>
  CRITICAL_SEVERITIES.has(severity.toUpperCase()) ||
  severity.toLowerCase() === 'blocker';

/**
 * Very small glob matcher: supports `*` (any chars except `/`), `**` (any chars
 * including `/`), `?` (any single char), and literal character matching.
 * Does NOT support brace expansion or character classes.
 *
 * We avoid a dependency on `minimatch` since it is not in the workspace lockfile.
 * For the typical patterns the LLM emits (`src/**`, `*.ts`, `tests/**`), this
 * implementation is correct. Edge cases (negation, brace expansion) are silently
 * treated as no-match — findings are KEPT, not dropped (fail-safe bias).
 */
export function matchGlob(filePath: string, pattern: string): boolean {
  // Convert glob to regex
  // Escape regex special chars first (except * and ?)
  let regexStr = '';
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i]!;
    if (ch === '*' && pattern[i + 1] === '*') {
      // `**` matches any sequence of characters including path separators
      regexStr += '.*';
      i += 2;
      // Skip a following `/` if present (e.g. `**/foo` → `.*foo`)
      if (pattern[i] === '/') i++;
    } else if (ch === '*') {
      // `*` matches anything except `/`
      regexStr += '[^/]*';
      i++;
    } else if (ch === '?') {
      regexStr += '[^/]';
      i++;
    } else {
      // Escape regex special characters
      regexStr += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
      i++;
    }
  }
  const regex = new RegExp(`^${regexStr}$`);
  return regex.test(filePath);
}

/** Returns true if `filePath` matches any glob in `patterns`. */
function matchesAny(filePath: string, patterns: string[]): boolean {
  return patterns.some((p) => matchGlob(filePath, p));
}

/**
 * Apply the scope filter to the grounded findings list.
 *
 * @param findings - Grounded findings from the review pipeline.
 * @param intent - Extracted PR intent (may be undefined — passthrough).
 * @param runLog - Run logger for `intent.scope_filtered` event.
 * @returns Filtered findings + trace.
 */
export function applyScopeFilter(
  findings: Finding[],
  intent: Intent | undefined,
  runLog: RunLogger,
): { findings: Finding[]; trace: ScopeFilterTrace } {
  const noop: ScopeFilterTrace = {
    dropped_count: 0,
    kept_out_of_scope_warnings: 0,
    dropped_files: [],
  };

  // Passthrough conditions
  if (!intent || !intent.out_of_scope_paths || intent.out_of_scope_paths.length === 0) {
    runLog.info('intent.scope_filtered', { ...noop, skipped: 'no out_of_scope_paths' });
    return { findings, trace: noop };
  }

  const outOfScopePaths = intent.out_of_scope_paths;
  const kept: Finding[] = [];
  let droppedCount = 0;
  const droppedFilesSet = new Set<string>();
  // Track which out-of-scope files have already received a warning finding
  const oosFindingEmittedForFile = new Set<string>();
  let keptOosWarnings = 0;

  for (const finding of findings) {
    if (!matchesAny(finding.file, outOfScopePaths)) {
      // In-scope (or unmatched) → always keep
      kept.push(finding);
      continue;
    }

    // Finding is on an out-of-scope file
    if (isCriticalOrBlocker(finding.severity)) {
      // Keep critical/blocker findings but tag them and deduplicate by file
      if (!oosFindingEmittedForFile.has(finding.file)) {
        kept.push({ ...finding, out_of_scope: true });
        oosFindingEmittedForFile.add(finding.file);
        keptOosWarnings++;
      }
      // If a warning was already emitted for this file+critical cluster, drop duplicates
      // (the first one survives — highest-severity is first in grounded order)
    } else {
      // Non-critical out-of-scope → drop
      droppedCount++;
      droppedFilesSet.add(finding.file); // RED-FLAG invariant: must push before returning
    }
  }

  const droppedFiles = Array.from(droppedFilesSet);
  const trace: ScopeFilterTrace = {
    dropped_count: droppedCount,
    kept_out_of_scope_warnings: keptOosWarnings,
    dropped_files: droppedFiles,
  };

  runLog.info('intent.scope_filtered', trace);

  return { findings: kept, trace };
}
