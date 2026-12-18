import type { BlastRadius, BriefSource, SmartDiffRole } from '@devdigest/shared';
import { addCounts, redactText } from '../../_shared/redact.js';
import {
  MAX_CALLERS_PER_SYMBOL,
  MAX_CALLERS_TOTAL,
  MAX_CORE_WIRING_FILES,
  MAX_CRITICAL_FINDINGS,
  MAX_CRONS,
  MAX_DESCRIPTION_CHARS,
  MAX_DOC_PATHS,
  MAX_ENDPOINTS,
  MAX_INTENT_ITEMS,
  MAX_INTENT_ITEM_CHARS,
  MAX_ISSUE_TITLES,
  MAX_PATH_LENGTH,
  MAX_SYMBOLS,
  MAX_TITLE_CHARS,
} from '../constants.js';
import type {
  BriefFacts,
  BriefFileRow,
  BriefPrRow,
  CallerFact,
  FileFact,
  FindingFact,
  FindingRow,
  HunkFact,
  NamedFact,
  RedactionCounts,
  ScopeFact,
  StoredIntentView,
  SymbolFact,
} from '../types.js';
import { parseHunkRanges } from './hunks.js';
import { deriveSignals, parseDependencyFacts } from './signals.js';

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const ABSOLUTE_PATH_RE = /^(?:[/\\]|[A-Za-z]:)/;
const ROLE_ORDER: Record<SmartDiffRole, number> = { core: 0, wiring: 1, tests: 2, docs: 3, boilerplate: 4 };
const SEVERITY_ORDER: Record<string, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };
const MAX_FILES_PER_GROUP = MAX_CORE_WIRING_FILES;

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** AC-44: path is longer than 512, has a control char, is absolute, has a `..` segment, or matches a secret pattern. */
export function isExcludedPath(path: string): boolean {
  if (path.length === 0 || path.length > MAX_PATH_LENGTH) return true;
  if (CONTROL_CHAR_RE.test(path)) return true;
  if (ABSOLUTE_PATH_RE.test(path)) return true;
  if (path.split(/[/\\]/).includes('..')) return true;
  return redactText(path).text !== path;
}

/** Cuts to `max` UTF-16 units without leaving a lone high surrogate. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const last = cut.charCodeAt(max - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

export function buildFacts(input: {
  pr: BriefPrRow;
  files: BriefFileRow[];
  roles: Map<string, SmartDiffRole>;
  tooBig: boolean;
  intent: StoredIntentView | null;
  blast: BlastRadius;
  findings: FindingRow[] | null;
  reviewForHead: boolean;
  docPaths: string[] | null;
}): {
  facts: BriefFacts;
  sources: BriefSource[];
  filesWithoutPatch: number;
  droppedPaths: number;
  redactionsInput: RedactionCounts;
} {
  const { pr, intent, blast } = input;
  let redactions: RedactionCounts = {};
  let droppedPaths = 0;

  /** Redacts (counting per class) then caps; secrets are cut out before the cap can split them. */
  const text = (value: string, max: number): string => {
    const r = redactText(value);
    redactions = addCounts(redactions, r.counts);
    return clip(r.text, max);
  };
  const pathOk = (path: string): boolean => {
    if (!isExcludedPath(path)) return true;
    droppedPaths += 1;
    return false;
  };

  const revisionProven = pr.filesHeadSha !== null && pr.filesHeadSha === pr.headSha;

  // ---- files (AC-44 first, then AC-8 order) ----
  const kept = input.files.filter((f) => pathOk(f.path));
  const parsed = kept.map((f) => ({ row: f, role: input.roles.get(f.path) ?? ('core' as SmartDiffRole) }));
  parsed.sort(
    (a, b) =>
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      b.row.additions + b.row.deletions - (a.row.additions + a.row.deletions) ||
      cmp(a.row.path, b.row.path),
  );
  let coreWiring = 0;
  let others = 0;
  const limited = parsed.filter((p) => {
    if (p.role === 'core' || p.role === 'wiring') return ++coreWiring <= MAX_FILES_PER_GROUP;
    return ++others <= MAX_FILES_PER_GROUP;
  });

  const files: FileFact[] = [];
  const hunks: HunkFact[] = [];
  const deps = [] as ReturnType<typeof parseDependencyFacts>;
  let filesWithoutPatch = 0;
  limited.forEach((p, i) => {
    const h = parseHunkRanges(p.row.patch, i);
    if (!h.valid) filesWithoutPatch += 1;
    hunks.push(...h.hunks);
    for (const d of parseDependencyFacts(p.row.path, p.row.patch, i)) deps.push({ ...d, name: text(d.name, MAX_TITLE_CHARS), id: `dep:${deps.length}` });
    files.push({
      id: `file:${i}`,
      path: p.row.path,
      role: p.role,
      additions: p.row.additions,
      deletions: p.row.deletions,
      hasPatch: h.valid,
    });
  });

  // ---- findings (AC-5: only for a proven revision) ----
  const findings: FindingFact[] = [];
  if (revisionProven && input.findings) {
    const rows = input.findings
      .filter((f) => pathOk(f.file))
      .sort(
        (a, b) =>
          (SEVERITY_ORDER[a.severity] ?? 3) - (SEVERITY_ORDER[b.severity] ?? 3) ||
          cmp(a.file, b.file) ||
          a.startLine - b.startLine ||
          cmp(a.id, b.id),
      );
    let critical = 0;
    for (const f of rows) {
      if (f.severity === 'CRITICAL' && ++critical > MAX_CRITICAL_FINDINGS) continue;
      findings.push({
        id: `finding:${findings.length}`,
        file: f.file,
        startLine: f.startLine,
        endLine: f.endLine,
        severity: f.severity,
        title: text(f.title, MAX_TITLE_CHARS),
      });
    }
  }

  // ---- blast: symbols, callers, endpoints, crons (AC-8 order, NFR-3 caps) ----
  const impact = new Map(blast.downstream.map((d) => [d.symbol, d]));
  const symbolRows = blast.changed_symbols
    .filter((s) => pathOk(s.file))
    .map((s) => ({ s, total: impact.get(s.name)?.callers_total ?? 0 }))
    .sort((a, b) => b.total - a.total || cmp(a.s.name, b.s.name) || cmp(a.s.file, b.s.file))
    .slice(0, MAX_SYMBOLS);
  const symbols: SymbolFact[] = [];
  const callers: CallerFact[] = [];
  symbolRows.forEach(({ s, total }, i) => {
    const id = `symbol:${i}`;
    symbols.push({ id, name: text(s.name, MAX_TITLE_CHARS), file: s.file, callersTotal: total });
    const own = [...(impact.get(s.name)?.callers ?? [])].sort(
      (a, b) => cmp(a.file, b.file) || a.line - b.line || cmp(a.name, b.name),
    );
    let perSymbol = 0;
    for (const c of own) {
      if (perSymbol >= MAX_CALLERS_PER_SYMBOL || callers.length >= MAX_CALLERS_TOTAL) break;
      if (!pathOk(c.file)) continue;
      perSymbol += 1;
      callers.push({
        id: `caller:${callers.length}`,
        name: text(c.name, MAX_TITLE_CHARS),
        file: c.file,
        line: c.line,
        symbolId: id,
      });
    }
  });
  const named = (prefix: string, values: string[], max: number): NamedFact[] =>
    [...new Set(values)]
      .sort(cmp)
      .slice(0, max)
      .map((v, i) => ({ id: `${prefix}:${i}`, value: text(v, MAX_TITLE_CHARS) }));
  const endpoints = named('endpoint', blast.downstream.flatMap((d) => d.endpoints_affected), MAX_ENDPOINTS);
  const crons = named('cron', blast.downstream.flatMap((d) => d.crons_affected), MAX_CRONS);

  // ---- intent, scopes, issues, description, docs ----
  const scopes: ScopeFact[] = [];
  if (intent) {
    for (const side of ['in', 'out'] as const) {
      const list = side === 'in' ? intent.in_scope : intent.out_of_scope;
      for (const item of list.slice(0, MAX_INTENT_ITEMS)) {
        scopes.push({ id: `scope:${scopes.length}`, side, value: text(item, MAX_INTENT_ITEM_CHARS) });
      }
    }
  }
  const issues: NamedFact[] = (intent?.issueTitles ?? [])
    .slice(0, MAX_ISSUE_TITLES)
    .map((t, i) => ({ id: `issue:${i}`, value: text(t, MAX_TITLE_CHARS) }));

  const body = pr.body?.trim() ?? '';
  const description = body.length > 0 ? text(body, MAX_DESCRIPTION_CHARS) : null;

  const docs: NamedFact[] = [...new Set(input.docPaths ?? [])]
    .filter(pathOk)
    .sort(cmp)
    .slice(0, MAX_DOC_PATHS)
    .map((value, i) => ({ id: `doc:${i}`, value }));

  // ---- signals (file rules + large_pr from deriveSignals; endpoint/cron signals here) ----
  const factsBlast = { degraded: blast.degraded, truncated: blast.truncated, indexSha: blast.index_sha };
  const derived = deriveSignals({ files, blast: factsBlast, tooBig: input.tooBig });
  const fileless = derived.filter((s) => s.file === null);
  const signals = [
    ...derived.filter((s) => s.file !== null),
    ...(endpoints.length > 0 ? [{ id: '', kind: 'public_surface' as const, file: null }] : []),
    ...(crons.length > 0 ? [{ id: '', kind: 'scheduled_job' as const, file: null }] : []),
    ...fileless,
  ].map((s, i) => ({ ...s, id: `signal:${i}` }));

  const facts: BriefFacts = {
    pr: {
      title: text(pr.title, MAX_TITLE_CHARS),
      author: text(pr.author, MAX_TITLE_CHARS),
      branch: text(pr.branch, MAX_TITLE_CHARS),
      base: text(pr.base, MAX_TITLE_CHARS),
      additions: pr.additions,
      deletions: pr.deletions,
    },
    description,
    files,
    hunks,
    findings,
    symbols,
    callers,
    endpoints,
    crons,
    scopes,
    issues,
    docs,
    signals,
    deps,
    intent: intent ? text(intent.intent, MAX_DESCRIPTION_CHARS) : null,
    blast: factsBlast,
  };

  // ---- sources: exactly one entry per kind (AC-2) ----
  const src = (
    kind: BriefSource['kind'],
    status: BriefSource['status'],
    reason: BriefSource['reason'] = null,
  ): BriefSource => ({ kind, status, reason });
  const sources: BriefSource[] = [
    src('pr_metadata', 'used'),
    revisionProven ? src('diff', 'used') : src('diff', 'stale', 'files_revision_unproven'),
    !intent
      ? src('intent', 'missing', 'intent_missing')
      : intent.head_sha !== pr.headSha
        ? src('intent', 'stale', 'intent_stale')
        : src('intent', 'used'),
    blast.degraded
      ? src('blast_radius', 'degraded', blast.reason)
      : blast.truncated
        ? src('blast_radius', 'truncated')
        : src('blast_radius', 'used'),
    !revisionProven
      ? src('findings', 'skipped', 'files_revision_unproven')
      : !input.reviewForHead
        ? src('findings', 'skipped', 'no_review_for_head')
        : src('findings', 'used'),
    !intent
      ? src('linked_issues', 'missing', 'intent_missing')
      : issues.length === 0
        ? src('linked_issues', 'skipped', 'none_linked')
        : src('linked_issues', 'used'),
    description === null ? src('description', 'skipped', 'empty') : src('description', 'used'),
    input.docPaths === null
      ? src('project_context', 'skipped', 'not_enabled')
      : docs.length === 0
        ? src('project_context', 'skipped', 'empty')
        : src('project_context', 'used'),
  ];

  return { facts, sources, filesWithoutPatch, droppedPaths, redactionsInput: redactions };
}
