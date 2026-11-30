import { isIP } from 'node:net';
import { domainToASCII } from 'node:url';

/** Pure SSRF helpers: host allowlist, IP range checks, URL validation. */

export function normalizeHost(host: string): string {
  const h = host.trim().replace(/\.$/, '');
  return domainToASCII(h.toLowerCase()).toLowerCase();
}

/** Exact match, or `*.domain` matching proper subdomains only. */
export function isHostAllowed(host: string, allowlist: readonly string[]): boolean {
  const h = normalizeHost(host);
  if (!h) return false;
  for (const raw of allowlist) {
    const p = raw.trim().toLowerCase();
    if (p.startsWith('*.')) {
      const apex = normalizeHost(p.slice(2));
      if (apex && h.length > apex.length + 1 && h.endsWith('.' + apex)) return true;
    } else if (normalizeHost(p) === h) {
      return true;
    }
  }
  return false;
}

function isPublicV4(a: number, b: number, c: number): boolean {
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0) return false; // 192.0.0.0/24, 192.0.2.0/24 (special/doc)
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
  if (a >= 224) return false; // multicast + reserved + broadcast
  return true;
}

function parseV4(ip: string): [number, number, number, number] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const n = m.slice(1, 5).map(Number) as [number, number, number, number];
  return n.every((x) => x <= 255) ? n : null;
}

/** Expand an IPv6 literal to 8 16-bit groups, or null when malformed. */
function parseV6(input: string): number[] | null {
  let ip = input.split('%')[0]!.toLowerCase();
  // trailing embedded IPv4 -> two groups
  const lastColon = ip.lastIndexOf(':');
  const tail = ip.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseV4(tail);
    if (!v4) return null;
    ip =
      ip.slice(0, lastColon + 1) +
      ((v4[0] << 8) | v4[1]).toString(16) +
      ':' +
      ((v4[2] << 8) | v4[3]).toString(16);
  }
  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const toGroups = (s: string): string[] => (s === '' ? [] : s.split(':'));
  const head = toGroups(halves[0]!);
  const rest = halves.length === 2 ? toGroups(halves[1]!) : [];
  let groups: string[];
  if (halves.length === 2) {
    const fill = 8 - head.length - rest.length;
    if (fill < 1) return null;
    groups = [...head, ...Array<string>(fill).fill('0'), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== 8) return null;
  const out: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    out.push(parseInt(g, 16));
  }
  return out;
}

/** True only for globally routable unicast addresses. Unparseable -> false. */
export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    const v = parseV4(ip);
    return v ? isPublicV4(v[0], v[1], v[2]) : false;
  }
  if (kind === 6) {
    const g = parseV6(ip);
    if (!g) return false;
    const [g0, g1, g2, g3, g4, g5, g6, g7] = g as [
      number, number, number, number, number, number, number, number,
    ];
    const embedded = (): boolean =>
      isPublicV4(g6 >> 8, g6 & 255, g7 >> 8);
    if (g.every((x) => x === 0)) return false; // ::
    // IPv4-mapped ::ffff:0:0/96
    if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) return embedded();
    // NAT64 64:ff9b::/96
    if (g0 === 0x64 && g1 === 0xff9b && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) return embedded();
    // Allow-list: global unicast 2000::/3 only. Rejects ::1, SIIT, IPv4-compatible,
    // 64:ff9b:1::/48, 100::/64, fec0::/10, fc00::/7, fe80::/10, ff00::/8, 5f00::/16.
    if ((g0 & 0xe000) !== 0x2000) return false;
    if (g0 === 0x2001 && g1 < 0x0200) return false; // 2001::/23 incl. Teredo
    if (g0 === 0x2001 && g1 === 0x0db8) return false; // documentation
    if (g0 === 0x2002) return false; // 6to4
    if (g0 === 0x3fff && g1 < 0x1000) return false; // 3fff::/20 documentation
    return true;
  }
  return false;
}

export type ValidateUrlResult =
  | { ok: true; url: URL }
  | { ok: false; reason: 'not_https' };

/** https only, no userinfo, default port, no backslashes / control chars. */
export function validateUrl(raw: string): ValidateUrlResult {
  const bad = { ok: false, reason: 'not_https' } as const;
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return bad;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000- \u007f]/.test(raw)) return bad;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return bad;
  }
  if (u.protocol !== 'https:') return bad;
  if (u.username || u.password) return bad;
  if (u.port !== '' && u.port !== '443') return bad;
  if (!u.hostname || u.hostname.includes('%')) return bad;
  // IP-literal hosts are never allowlisted hostnames.
  const bare = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(bare) !== 0) return bad;
  return { ok: true, url: u };
}
