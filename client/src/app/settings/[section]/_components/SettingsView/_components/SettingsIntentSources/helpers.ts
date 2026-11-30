/** Mirrors the server's IntentHostPattern (kept local: no value import from @devdigest/shared). */
export const HOST_PATTERN = /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const MAX_ALLOWLIST_ENTRIES = 50;

/** Shared/public suffixes: a wildcard on these would trust every tenant (prompt-injection surface). */
export const PUBLIC_SUFFIXES = [
  "co.uk", "org.uk", "ac.uk", "gov.uk", "com.au", "net.au", "org.au", "co.nz", "co.jp", "co.in", "com.br",
  "github.io", "gitlab.io", "pages.dev", "workers.dev", "vercel.app", "netlify.app", "herokuapp.com",
  "web.app", "firebaseapp.com", "azurewebsites.net", "onrender.com", "fly.dev", "surge.sh",
  "blogspot.com", "wordpress.com",
] as const;

export type HostErrorKey =
  | "empty"
  | "scheme"
  | "path"
  | "port"
  | "whitespace"
  | "wildcard"
  | "publicSuffix"
  | "format"
  | "duplicate"
  | "limit";

export type NormalizeResult = { ok: true; value: string } | { ok: false; error: HostErrorKey };

/** Validate + normalize a typed host pattern against the current list. */
export function normalizeHostPattern(raw: string, existing: readonly string[] = []): NormalizeResult {
  const value = raw.trim().toLowerCase();
  if (!value) return { ok: false, error: "empty" };
  if (/\s/.test(value)) return { ok: false, error: "whitespace" };
  if (value.includes("://")) return { ok: false, error: "scheme" };
  if (value.includes("/") || value.includes("?") || value.includes("#")) return { ok: false, error: "path" };
  if (value.includes(":")) return { ok: false, error: "port" };
  if (value === "*" || (value.includes("*") && !value.startsWith("*."))) {
    return { ok: false, error: "wildcard" };
  }
  if (!HOST_PATTERN.test(value)) return { ok: false, error: "format" };
  if (value.startsWith("*.") && (PUBLIC_SUFFIXES as readonly string[]).includes(value.slice(2))) {
    return { ok: false, error: "publicSuffix" };
  }
  if (existing.includes(value)) return { ok: false, error: "duplicate" };
  if (existing.length >= MAX_ALLOWLIST_ENTRIES) return { ok: false, error: "limit" };
  return { ok: true, value };
}
