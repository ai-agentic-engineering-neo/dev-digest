const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return ' ';
      return String.fromCodePoint(code);
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const RAW_TAGS = new Set(['script', 'style', 'nav', 'head', 'noscript', 'svg']);
const BLOCK_TAGS = new Set([
  'p', 'div', 'br', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'tr', 'table', 'section', 'article', 'header', 'footer', 'pre', 'blockquote',
]);
const TAG_NAME_RE = /^(\/?)([a-z][a-z0-9_]*)/;
const MAX_TAG_NAME_SCAN = 40;

/** ASCII-only lowercase: never changes string length (unlike toLowerCase). */
const asciiLower = (s: string): string =>
  s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));

/**
 * Single-pass O(n) tag stripper. Block tags -> '\n'; script/style/nav/head/
 * noscript/svg dropped with their content; other tags and comments -> ' '.
 * An unclosed `<!--` drops the rest of the input (as browsers do); a '<' with
 * no later '>' stays text.
 */
function stripTags(html: string): string {
  const lower = asciiLower(html);
  const out: string[] = [];
  const noCloser = new Set<string>(); // raw tag names with no closer: searched once only
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      out.push(html.slice(i));
      break;
    }
    out.push(html.slice(i, lt));
    if (lower.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end < 0) break; // unclosed comment swallows the rest
      out.push(' ');
      i = end + 3;
      continue;
    }
    const gt = html.indexOf('>', lt + 1);
    if (gt < 0) {
      out.push(html.slice(lt)); // no later '>' anywhere: rest is text
      break;
    }
    const m = TAG_NAME_RE.exec(lower.slice(lt + 1, Math.min(gt, lt + MAX_TAG_NAME_SCAN)));
    const closing = m?.[1] === '/';
    const name = m?.[2];
    if (name && !closing && RAW_TAGS.has(name) && !noCloser.has(name) && !/\w/.test(lower[lt + 1 + name.length] ?? ' ')) {
      const closer = new RegExp(`</${name}\\s*>`, 'g');
      closer.lastIndex = gt + 1;
      const c = closer.exec(lower);
      if (c) {
        out.push(' ');
        i = c.index + c[0].length;
        continue;
      }
      noCloser.add(name);
    }
    // `\b` after the name: the slice is cut at MAX_TAG_NAME_SCAN so a longer run is not a known tag
    const isKnownBlock =
      !!name &&
      BLOCK_TAGS.has(name) &&
      !/\w/.test(lower[lt + 1 + (closing ? 1 : 0) + name.length] ?? ' ');
    out.push(isKnownBlock ? '\n' : ' ');
    i = gt + 1;
  }
  return out.join('');
}

/** Minimal HTML -> plain text. Output is text, never HTML. */
export function htmlToText(html: string): string {
  let s = stripTags(html);
  s = decodeEntities(s);
  // a decoded `&lt;` must not become a tag-like construct downstream
  s = s.replace(/[<>]/g, ' ');
  return s
    .split('\n')
    .map((l) => l.replace(/[ \t\f\v\r]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
