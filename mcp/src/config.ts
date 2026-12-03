import { DEFAULT_API_URL } from './constants.js';

export interface McpConfig {
  apiUrl: string;
}

/** Read config from env; throws a readable Error for an invalid DEVDIGEST_API_URL. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  const raw = env.DEVDIGEST_API_URL?.trim() || DEFAULT_API_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`DEVDIGEST_API_URL is not a valid URL: "${raw}"`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`DEVDIGEST_API_URL must use http: or https: (got ${url.protocol})`);
  }
  return { apiUrl: raw.replace(/\/+$/, '') };
}
