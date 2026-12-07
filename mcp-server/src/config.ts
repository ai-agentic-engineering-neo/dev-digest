export const DEFAULT_API_URL = 'http://localhost:3001';
export const POLL_INTERVAL_MS = 4000;
export const DEFAULT_WAIT_S = 100;
export const MIN_WAIT_S = 5;
export const MAX_WAIT_S = 110;
export const HTTP_TIMEOUT_MS = 15000;
export const RATIONALE_MAX = 300;
export const SUMMARY_MAX = 600;
export const DESCRIPTION_MAX = 200;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 50;
export const DEFAULT_CONVENTIONS_LIMIT = 30;
export const KNOWN_PRS_MAX = 20;
export const BLAST_SYMBOLS_MAX = 50;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface Config {
  apiUrl: string;
}

/**
 * Reads DEVDIGEST_API_URL. Only loopback hosts are accepted: the API's Host guard
 * allows nothing else, and this adapter must never talk to a remote server.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const raw = (env['DEVDIGEST_API_URL'] ?? '').trim() || DEFAULT_API_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`DEVDIGEST_API_URL is not a valid URL: ${raw}`);
  }
  if (url.protocol !== 'http:' || !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error(
      `DEVDIGEST_API_URL must be an http URL on localhost, 127.0.0.1 or [::1], got: ${raw}`,
    );
  }
  return { apiUrl: raw.replace(/\/+$/, '') };
}
