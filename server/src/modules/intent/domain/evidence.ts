import type {
  ChangedFile,
  EvidenceBlock,
  IntentSource,
  LinkedResult,
  PullInputs,
} from './intent.js';
import type { ExternalLink } from './links.js';
import { sanitizeLine } from './sanitize.js';

/** What goes to the model, and how much of it. Each source has its own budget. */
export const EVIDENCE_LIMITS = {
  docChars: 40_000,
  docsTotalChars: 60_000,
  /** Kept for every later document, so a big first one cannot push it out. */
  docReserveChars: 5_000,
  issueChars: 6_000,
  descriptionChars: 8_000,
  titleChars: 300,
  commits: 30,
  commitChars: 200,
  paths: 150,
  diffFiles: 20,
  diffFileChars: 800,
  diffTotalChars: 6_000,
} as const;

const SUBSTANTIVE = { chars: 120, words: 15 } as const;

const HEADINGS_MARKER = '\n[… truncated; remaining headings follow …]\n';

const GENERATED_PATHS: readonly RegExp[] = [
  /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|go\.sum)$/i,
  /(?:^|\/)[^/]*\.lock(?:b)?$/i,
  /(?:^|\/)(?:dist|build|__generated__|generated)\//i,
  /\.(?:min\.(?:js|css)|map|snap|pb\.go)$/i,
  /\.generated\.[^/]+$|_pb2\.py$/i,
  /(?:^|\/)migrations\/meta\//i,
];

export interface Cut {
  text: string;
  truncated: boolean;
}

/** The PR description without HTML comments (template hints are not the author's words). */
export function cleanBody(body: string | null): string {
  return (body ?? '').replace(/<!--[\s\S]*?(?:-->|$)/g, '').trim();
}

export function isSubstantiveDescription(cleaned: string): boolean {
  const characters = cleaned.replace(/\s+/g, '').length;
  const words = cleaned.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return characters >= SUBSTANTIVE.chars && words >= SUBSTANTIVE.words;
}

/** Cuts at a line end; a first line longer than the budget is cut inside. */
export function truncateAtLine(text: string, max: number): Cut {
  if (text.length <= max) return { text, truncated: false };
  const end = text.lastIndexOf('\n', max);
  return { text: text.slice(0, end > 0 ? end : Math.max(max, 0)), truncated: true };
}

/** Markdown / AsciiDoc headings outside fenced code, with their offsets. */
function headings(text: string): { offset: number; line: string }[] {
  const found: { offset: number; line: string }[] = [];
  let offset = 0;
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && /^(?:#{1,6}|={1,6})\s+\S/.test(line)) {
      found.push({ offset, line: line.slice(0, 200) });
    }
    offset += line.length + 1;
  }
  return found;
}

/** Keeps the beginning of a document and every heading after the cut. */
export function truncateDoc(text: string, max: number): Cut {
  if (text.length <= max) return { text, truncated: false };
  const all = headings(text);
  const allChars = all.reduce((n, h) => n + h.line.length + 1, 0);
  // Headings never take more than three quarters of the budget.
  const headBudget = Math.max(
    max - HEADINGS_MARKER.length - allChars,
    Math.floor(max / 4) - HEADINGS_MARKER.length,
  );
  const head = truncateAtLine(text, headBudget).text;
  const tail = all
    .filter((h) => h.offset >= head.length)
    .map((h) => h.line)
    .join('\n');
  if (!tail) return truncateAtLine(text, max);
  const room = max - head.length - HEADINGS_MARKER.length;
  return { text: `${head}${HEADINGS_MARKER}${truncateAtLine(tail, room).text}`, truncated: true };
}

/** The stored files; the diff of a review run stands in while none are stored. */
export function effectiveFiles(
  stored: readonly ChangedFile[],
  fromDiff: readonly ChangedFile[] = [],
): ChangedFile[] {
  const files = stored.length > 0 ? stored : fromDiff;
  return [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function diffFragments(files: readonly ChangedFile[]): Cut {
  const candidates = files.filter(
    (f) => f.patch && !GENERATED_PATHS.some((re) => re.test(f.path)),
  );
  const parts: string[] = [];
  let used = 0;
  let truncated = candidates.length > EVIDENCE_LIMITS.diffFiles;
  for (const file of candidates.slice(0, EVIDENCE_LIMITS.diffFiles)) {
    const room = Math.min(EVIDENCE_LIMITS.diffFileChars, EVIDENCE_LIMITS.diffTotalChars - used);
    if (room <= 0) {
      truncated = true;
      break;
    }
    const cut = truncateAtLine(file.patch!, room);
    truncated ||= cut.truncated;
    used += cut.text.length;
    parts.push(`--- ${sanitizeLine(file.path, 300)}\n${cut.text}`);
  }
  return { text: parts.join('\n'), truncated };
}

export interface Evidence {
  /** The model input, highest priority first. */
  blocks: EvidenceBlock[];
  sources: IntentSource[];
  substantive: boolean;
}

/**
 * Turns the PR and its linked sources into the model input and the `sources`
 * list. Never empty: the title is always there.
 */
export function buildEvidence(input: {
  pull: PullInputs;
  /** Effective changed files (see `effectiveFiles`). */
  files: readonly ChangedFile[];
  linked: readonly LinkedResult[];
  external: readonly ExternalLink[];
}): Evidence {
  const { pull, files, linked, external } = input;
  const blocks: EvidenceBlock[] = [];
  const sources: IntentSource[] = [];
  const add = (
    kind: EvidenceBlock['kind'],
    ref: string | null,
    cut: Cut,
    status: IntentSource['status'] = cut.text ? 'used' : 'empty',
  ) => {
    if (cut.text) blocks.push({ kind, ref, text: cut.text });
    sources.push({ kind, ref, status, truncated: cut.truncated });
  };

  const docs = linked.filter((l) => l.kind === 'doc');
  const readDocs = docs.filter((d) => d.status === 'used').length;
  let docChars: number = EVIDENCE_LIMITS.docsTotalChars;
  let docsLeft = readDocs;
  for (const doc of docs) {
    if (doc.status !== 'used') {
      sources.push({ kind: 'doc', ref: doc.ref, status: doc.status, truncated: false });
      continue;
    }
    docsLeft -= 1;
    const budget = Math.min(
      EVIDENCE_LIMITS.docChars,
      docChars - docsLeft * EVIDENCE_LIMITS.docReserveChars,
    );
    const cut = truncateDoc(doc.text.trim(), budget);
    docChars -= cut.text.length;
    add('doc', doc.ref, cut);
  }

  for (const issue of linked.filter((l) => l.kind === 'issue')) {
    if (issue.status !== 'used') {
      sources.push({ kind: 'issue', ref: issue.ref, status: issue.status, truncated: false });
      continue;
    }
    add('issue', issue.ref, truncateAtLine(issue.text.trim(), EVIDENCE_LIMITS.issueChars));
  }

  // A short description still goes to the model, but does not count as a source.
  const description = cleanBody(pull.body);
  const substantive = isSubstantiveDescription(description);
  add(
    'description',
    null,
    truncateAtLine(description, EVIDENCE_LIMITS.descriptionChars),
    substantive ? 'used' : 'empty',
  );

  const line = (text: string) => ({
    text: sanitizeLine(text, EVIDENCE_LIMITS.titleChars),
    truncated: false,
  });
  add('title', null, line(pull.title));
  add('branch', null, line(pull.branch));

  const commits = pull.commits
    .map((message) => message.split('\n')[0]!.trim())
    .filter((message) => message !== '');
  add('commits', null, {
    text: commits
      .slice(0, EVIDENCE_LIMITS.commits)
      .map((m) => `- ${m.slice(0, EVIDENCE_LIMITS.commitChars)}`)
      .join('\n'),
    truncated:
      commits.length > EVIDENCE_LIMITS.commits ||
      commits.some((m) => m.length > EVIDENCE_LIMITS.commitChars),
  });

  add('paths', null, {
    text: files
      .slice(0, EVIDENCE_LIMITS.paths)
      .map((f) => `${sanitizeLine(f.path, 300)} +${f.additions}/-${f.deletions}`)
      .join('\n'),
    truncated: files.length > EVIDENCE_LIMITS.paths,
  });

  // Code fragments only stand in for missing documentation.
  const documented = linked.some((l) => l.status === 'used');
  if (!documented && !substantive) add('diff', null, diffFragments(files));

  for (const link of external) {
    sources.push({ kind: 'external', ref: link.url, status: 'not_fetched', truncated: false });
  }

  return { blocks, sources, substantive };
}
