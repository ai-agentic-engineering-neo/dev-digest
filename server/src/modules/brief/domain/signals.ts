import {
  AUTH_SEGMENT_RE,
  CI_PATH_RE,
  CONFIG_PATH_RE,
  DEPENDENCY_PATH_RE,
  DEP_NAME_RE,
  MIGRATION_PATH_RE,
} from '../constants.js';
import type { BriefFacts, DepFact, SignalFact, SignalKind } from '../types.js';

const PATH_RULES: ReadonlyArray<readonly [SignalKind, RegExp]> = [
  ['auth', AUTH_SEGMENT_RE],
  ['migration', MIGRATION_PATH_RE],
  ['config', CONFIG_PATH_RE],
  ['dependency', DEPENDENCY_PATH_RE],
  ['ci', CI_PATH_RE],
];

/**
 * Deterministic risk signals (AC-10): path rules and `deleted_test` per file (file order), then
 * `large_pr`. `public_surface` / `scheduled_job` need the endpoint/cron facts and are appended
 * by `buildFacts`, which also renumbers the ids.
 */
export function deriveSignals(input: {
  files: BriefFacts['files'];
  blast: BriefFacts['blast'];
  tooBig: boolean;
}): SignalFact[] {
  const kinds: Array<{ kind: SignalKind; file: string | null }> = [];
  for (const f of input.files) {
    for (const [kind, re] of PATH_RULES) if (re.test(f.path)) kinds.push({ kind, file: f.path });
    if (f.role === 'tests' && f.additions === 0 && f.deletions > 0) {
      kinds.push({ kind: 'deleted_test', file: f.path });
    }
  }
  if (input.tooBig) kinds.push({ kind: 'large_pr', file: null });
  return kinds.map((s, i) => ({ id: `signal:${i}`, kind: s.kind, file: s.file }));
}

const MAX_DEPS_PER_FILE = 50;
const NON_DEP_KEYS = new Set([
  'name', 'version', 'description', 'main', 'module', 'types', 'type', 'license', 'private',
  'author', 'homepage', 'repository', 'engines', 'node', 'npm', 'pnpm', 'bin', 'files', 'keywords',
]);
const JSON_KEY_RE = /^\+\s*"([^"\\]{1,230})"\s*:/;
const REQ_NAME_RE = /^\+([A-Za-z0-9][A-Za-z0-9._-]{0,213})\s*(?:[=<>~!]=?|\[|;|$)/;
const HEADER_RE = /^@@ -\d{1,9}(?:,\d{1,9})? \+(\d{1,9})(?:,\d{1,9})? @@/;

/**
 * Dependency names from the `+` lines of a manifest patch (AC-10). Only names matching
 * `DEP_NAME_RE` and their new-side line leave this function; nothing else of a patch line does.
 */
export function parseDependencyFacts(
  path: string,
  patch: string | null,
  _fileIndex: number,
): DepFact[] {
  if (patch === null || !DEPENDENCY_PATH_RE.test(path)) return [];
  const base = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  const isJson = base === 'package.json';
  const isReq = base.startsWith('requirements');
  if (!isJson && !isReq) return [];

  const deps: DepFact[] = [];
  let newLine: number | null = null;
  let pos = 0;
  while (pos < patch.length && deps.length < MAX_DEPS_PER_FILE) {
    let end = patch.indexOf('\n', pos);
    if (end === -1) end = patch.length;
    const first = patch.charCodeAt(pos);
    if (first === 64 /* @ */) {
      const h = HEADER_RE.exec(patch.slice(pos, Math.min(end, pos + 80)));
      if (h) newLine = Number(h[1]);
    } else if (newLine !== null && first === 43 /* + */) {
      const line = patch.slice(pos, Math.min(end, pos + 300));
      const m = isJson ? JSON_KEY_RE.exec(line) : REQ_NAME_RE.exec(line);
      const name = m?.[1];
      if (name && DEP_NAME_RE.test(name) && !(isJson && NON_DEP_KEYS.has(name))) {
        deps.push({ id: `dep:${deps.length}`, name, path, line: newLine });
      }
      newLine += 1;
    } else if (newLine !== null && first === 32 /* space */) {
      newLine += 1;
    }
    pos = end + 1;
  }
  return deps;
}
