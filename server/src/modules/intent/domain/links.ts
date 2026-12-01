import type { RepoCoords } from './intent.js';

/**
 * Which links of an author's text are followed. Only coordinates (owner, repo,
 * number, path, ref) leave this file: the URL itself is never requested.
 */

export const LINK_LIMITS = {
  docs: 3,
  issues: 3,
  parsed: 20,
  /** Characters of one text that are searched (GitHub's limit for a PR body). */
  textChars: 65_536,
} as const;

const MAX_PATH_CHARS = 300;
const MAX_EXTERNAL_CHARS = 200;

export interface DocLink {
  type: 'doc';
  repo: RepoCoords;
  path: string;
  /** Ref written in a blob URL; null for a relative path. */
  ref: string | null;
  /** False for a file that is not a text document: listed, never read. */
  supported: boolean;
  /** The path or the link text names a plan, spec, RFC or design. */
  priority: boolean;
}

export interface IssueLink {
  type: 'issue';
  repo: RepoCoords;
  number: number;
}

export interface ExternalLink {
  type: 'external';
  /** Display only: no user info, query or fragment. */
  url: string;
}

export type ParsedLink = DocLink | IssueLink | ExternalLink;

const DOC_EXTENSION = /\.(?:md|mdx|markdown|txt|rst|adoc)$/i;
const PRIORITY_WORDS = /plan|spec|rfc|design/i;
/** Quotes, angle brackets, control characters and line breaks (as in conventions). */
const UNSAFE_CHARS = /["'`<>\p{Cc}\p{Zl}\p{Zp}]/u;
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]*)$/;
const REPO_NAME = /^[A-Za-z0-9._-]+$/;

const HTML_COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
/** An opening fence; a backtick fence has no further backtick on its line. */
const FENCE = /^[ \t]*(?:(`{3,})[^`]*$|(~{3,}))/;
/** No part runs past the next image opening, so unclosed openings cost linear time. */
const IMAGE = /!\[(?:(?!!\[)[^\]\n])*\]\((?:(?!!\[)[^)\n])*\)|<img\b(?:(?!<img\b)[^>])*>/gi;
const MARKDOWN_LINK = /\[((?:[^[\]\n]|\[[^[\]\n]*\])*)\]\(\s*([^()\s]+)(?:\s+"[^"\n]*")?\s*\)/g;
const URL_IN_TEXT = /https?:\/\/[^\s<>()[\]"'`]+/gi;
const CROSS_REPO_ISSUE =
  /(?<![\w./-])([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+)#(\d{1,9})(?!\w)/g;
const LOCAL_ISSUE = /(?<![\w&#/])#(\d{1,9})(?!\w)/g;
/** A bare relative path to a text document, with any `#anchor` after it. */
const RELATIVE_DOC =
  /(?<![\p{L}\p{N}_.\-/\\@~+:])((?:\.{0,2}\/)?[\p{L}\p{N}_.\-@~+]+(?:\/[\p{L}\p{N}_.\-@~+]+)*\.(?:md|mdx|markdown|txt|rst|adoc))(?![\p{L}\p{N}_/-]|\.[\p{L}\p{N}])(?:#[\p{L}\p{N}_-]*)?/giu;
/** A markdown link target that is an issue number rather than a path. */
const ISSUE_TARGET = /^(?:[\w.-]+\/[\w.-]+)?#\d+$/;

/** Drops fenced code blocks; an unclosed fence runs to the end. */
function stripFencedBlocks(text: string): string {
  const kept: string[] = [];
  let open: string | null = null;
  for (const line of text.split('\n')) {
    if (open) {
      const closing = line.trim();
      if (closing.startsWith(open) && [...closing].every((c) => c === open![0])) open = null;
      continue;
    }
    const fence = FENCE.exec(line.replace(/\r$/, ''));
    if (fence) open = (fence[1] ?? fence[2])!;
    else kept.push(line);
  }
  return kept.join('\n');
}

export function isSameRepo(a: RepoCoords, b: RepoCoords): boolean {
  return (
    a.owner.toLowerCase() === b.owner.toLowerCase() && a.name.toLowerCase() === b.name.toLowerCase()
  );
}

/** A repo-relative path that is safe to send to the contents API and to write into a prompt. */
export function isSafePath(path: string): boolean {
  if (path.length === 0 || path.length > MAX_PATH_CHARS) return false;
  if (UNSAFE_CHARS.test(path) || path.includes('\\')) return false;
  return path
    .split('/')
    .every((s) => s !== '' && s !== '.' && s !== '..' && s.toLowerCase() !== '.git');
}

/** Percent-decodes one URL segment; null when it is malformed or hides a slash. */
function decodeSegment(segment: string): string | null {
  try {
    const decoded = decodeURIComponent(segment);
    return decoded.includes('/') ? null : decoded;
  } catch {
    return null;
  }
}

function decodePath(segments: string[]): string | null {
  const decoded = segments.map(decodeSegment);
  if (decoded.some((s) => s === null)) return null;
  const path = decoded.join('/');
  return isSafePath(path) ? path : null;
}

function externalLink(url: string): ExternalLink {
  const display = url
    .replace(/[?#].*$/s, '')
    .replace(/^([a-z]+:\/\/)[^/]*@/i, '$1')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, '');
  return { type: 'external', url: display.slice(0, MAX_EXTERNAL_CHARS) };
}

interface Context {
  textRepo: RepoCoords;
  prRepo: RepoCoords;
  prNumber: number;
}

/** Coordinates under the PR repository owner, spelled like the PR repository when it is that one. */
function sameOwnerRepo(owner: string, name: string, ctx: Context): RepoCoords | null {
  if (!OWNER.test(owner) || !REPO_NAME.test(name) || name === '.' || name === '..') return null;
  if (owner.toLowerCase() !== ctx.prRepo.owner.toLowerCase()) return null;
  const repo = { owner, name };
  return isSameRepo(repo, ctx.prRepo) ? ctx.prRepo : repo;
}

function issueLink(repo: RepoCoords, number: number, ctx: Context): IssueLink | null {
  if (number <= 0) return null;
  if (number === ctx.prNumber && isSameRepo(repo, ctx.prRepo)) return null;
  return { type: 'issue', repo, number };
}

const TRAILING_PUNCTUATION = '.,;:!?*_';

/** A loop, not `/[…]+$/`: that pattern is quadratic on a run that a letter ends. */
function trimTrailingPunctuation(url: string): string {
  let end = url.length;
  while (end > 0 && TRAILING_PUNCTUATION.includes(url[end - 1]!)) end -= 1;
  return url.slice(0, end);
}

/** The searched part of a text; a word cut in two by the limit is dropped. */
function searchedPart(text: string): string {
  const max = LINK_LIMITS.textChars;
  if (text.length <= max) return text;
  let end: number = max;
  while (end > 0 && !/\s/.test(text[end]!)) end -= 1;
  return text.slice(0, end);
}

/** A link for an absolute http(s) URL; null when it points at nothing worth listing. */
function parseUrl(raw: string, text: string, ctx: Context): ParsedLink | null {
  const url = trimTrailingPunctuation(raw);
  const github = /^https?:\/\/(?:www\.)?github\.com\/([^?#]*)/i.exec(url);
  if (!github) return externalLink(url);

  const segments = github[1]!.split('/');
  if (segments.at(-1) === '') segments.pop();
  const [owner = '', name = '', kind, ...rest] = segments;
  const repo = sameOwnerRepo(owner, name, ctx);
  if (!repo) return externalLink(url);

  if ((kind === 'issues' || kind === 'pull') && /^\d{1,9}$/.test(rest[0] ?? '')) {
    return issueLink(repo, Number(rest[0]), ctx);
  }
  if (kind === 'blob' && rest.length >= 2) {
    const [rawRef = '', ...pathSegments] = rest;
    const ref = decodeSegment(rawRef);
    const path = decodePath(pathSegments);
    // A rejected path or ref is dropped altogether.
    if (!path || !ref || !isSafePath(ref)) return null;
    return {
      type: 'doc',
      repo,
      path,
      ref,
      supported: DOC_EXTENSION.test(path),
      priority: PRIORITY_WORDS.test(path) || PRIORITY_WORDS.test(text),
    };
  }
  return externalLink(url);
}

function relativeDoc(target: string, text: string, ctx: Context): DocLink | null {
  const withoutDot = target.replace(/^(?:\.\/)+/, '');
  const path = decodePath(withoutDot.split('/'));
  if (!path || !DOC_EXTENSION.test(path)) return null;
  return {
    type: 'doc',
    repo: ctx.textRepo,
    path,
    ref: null,
    supported: true,
    priority: PRIORITY_WORDS.test(path) || PRIORITY_WORDS.test(text),
  };
}

/**
 * Links of one author-written text. `repo` is the repository the text belongs to
 * (relative paths and `#N` resolve there). HTML comments, fenced code blocks and
 * images are ignored, as is everything after `LINK_LIMITS.textChars`.
 */
export function parseLinks(
  body: string,
  repo: RepoCoords,
  prNumber: number,
  prRepo: RepoCoords = repo,
): ParsedLink[] {
  const ctx: Context = { textRepo: repo, prRepo, prNumber };
  const found: ParsedLink[] = [];
  const add = (link: ParsedLink | null) => {
    if (link) found.push(link);
  };

  const searched = searchedPart(body).replace(HTML_COMMENT, ' ');
  let text = stripFencedBlocks(searched).replace(IMAGE, ' ');

  // Each form is removed once read, so a later pattern cannot read part of it again.
  text = text.replace(MARKDOWN_LINK, (_all, label: string, target: string) => {
    if (/^https?:\/\//i.test(target)) add(parseUrl(target, label, ctx));
    else if (ISSUE_TARGET.test(target)) return ` ${target} `;
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(target)) {
      add(relativeDoc(target.replace(/[?#].*$/, ''), label, ctx));
    }
    return ' ';
  });
  text = text.replace(URL_IN_TEXT, (url) => {
    add(parseUrl(url, '', ctx));
    return ' ';
  });
  // Before the issue forms: `docs/a.md#3` is a document with an anchor.
  text = text.replace(RELATIVE_DOC, (_all, path: string) => {
    add(relativeDoc(path, '', ctx));
    return ' ';
  });
  text = text.replace(CROSS_REPO_ISSUE, (all: string, owner: string, name: string, n: string) => {
    const target = sameOwnerRepo(owner, name, ctx);
    add(target ? issueLink(target, Number(n), ctx) : { type: 'external', url: all });
    return ' ';
  });
  for (const match of text.matchAll(LOCAL_ISSUE)) {
    add(issueLink(ctx.textRepo, Number(match[1]), ctx));
  }

  return dedupeLinks(found);
}

function linkKey(link: ParsedLink): string {
  if (link.type === 'external') return `external:${link.url}`;
  const repo = `${link.repo.owner}/${link.repo.name}`.toLowerCase();
  return link.type === 'issue' ? `issue:${repo}#${link.number}` : `doc:${repo}:${link.path}`;
}

/** The first occurrence wins; a plan or spec mention anywhere keeps the priority. */
export function dedupeLinks(links: readonly ParsedLink[]): ParsedLink[] {
  const byKey = new Map<string, ParsedLink>();
  for (const link of links) {
    const key = linkKey(link);
    const seen = byKey.get(key);
    if (!seen) byKey.set(key, link);
    else if (seen.type === 'doc' && link.type === 'doc' && link.priority && !seen.priority) {
      byKey.set(key, { ...seen, priority: true });
    }
  }
  return [...byKey.values()];
}

export interface LinkPlan {
  /** Issues to read, then the ones over the limit. */
  issues: IssueLink[];
  skippedIssues: IssueLink[];
  /** Documents to read, those that are not text documents, and those over the limit. */
  docs: DocLink[];
  unsupportedDocs: DocLink[];
  skippedDocs: DocLink[];
  external: ExternalLink[];
}

/**
 * Applies the limits. Pass the links in origin order (description, linked
 * issues, commits); documents naming a plan or spec move to the front.
 */
export function planLinks(links: readonly ParsedLink[]): LinkPlan {
  const unique = dedupeLinks(links);
  const allIssues = unique.filter((l) => l.type === 'issue');
  const allDocs = unique
    .filter((l) => l.type === 'doc')
    .sort((a, b) => Number(b.priority) - Number(a.priority));

  // The issues that get read come first, so the cap on parsed links never drops them.
  const kept = new Set<ParsedLink>(
    [
      ...allIssues.slice(0, LINK_LIMITS.issues),
      ...allDocs,
      ...allIssues.slice(LINK_LIMITS.issues),
      ...unique.filter((l) => l.type === 'external'),
    ].slice(0, LINK_LIMITS.parsed),
  );
  const issues = allIssues.filter((l) => kept.has(l));
  const docs = allDocs.filter((l) => kept.has(l));
  const readable = docs.filter((d) => d.supported);

  return {
    issues: issues.slice(0, LINK_LIMITS.issues),
    skippedIssues: issues.slice(LINK_LIMITS.issues),
    docs: readable.slice(0, LINK_LIMITS.docs),
    unsupportedDocs: docs.filter((d) => !d.supported),
    skippedDocs: readable.slice(LINK_LIMITS.docs),
    external: unique.filter((l) => l.type === 'external').filter((l) => kept.has(l)),
  };
}

/** `#12`, or `owner/name#12` for another repository. */
export function issueRef(link: IssueLink, prRepo: RepoCoords): string {
  const local = `#${link.number}`;
  return isSameRepo(link.repo, prRepo) ? local : `${link.repo.owner}/${link.repo.name}${local}`;
}

/** `path@ref`, prefixed with `owner/name:` for another repository. */
export function docRef(
  repo: RepoCoords,
  path: string,
  ref: string | null,
  prRepo: RepoCoords,
): string {
  const shortRef = ref && /^[0-9a-f]{40}$/i.test(ref) ? ref.slice(0, 7) : ref;
  const prefix = isSameRepo(repo, prRepo) ? '' : `${repo.owner}/${repo.name}:`;
  return `${prefix}${path}${shortRef ? `@${shortRef}` : ''}`;
}
