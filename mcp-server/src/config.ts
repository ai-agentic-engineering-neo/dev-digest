import { z } from 'zod';
import {
  DEFAULT_API_URL,
  DEFAULT_RUN_TIMEOUT_S,
  LOOPBACK_HOSTS,
  POLL_INTERVAL_MS,
  REQUEST_TIMEOUT_MS,
} from './constants';

export interface Config {
  /** API base URL without a trailing slash. */
  apiUrl: string;
  runTimeoutMs: number;
  pollIntervalMs: number;
  requestTimeoutMs: number;
}

const ApiUrl = z
  .string()
  .url()
  // zod 3 still runs a refine after a failed .url(), so parse defensively here.
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      LOOPBACK_HOSTS.includes(url.hostname) &&
      url.search === '' &&
      url.hash === ''
    );
  }, 'must be an http(s) URL on a loopback host (127.0.0.1, localhost, ::1), without a query string or hash')
  .transform((value) => value.replace(/\/+$/, ''));

const Env = z.object({
  DEVDIGEST_API_URL: ApiUrl.default(DEFAULT_API_URL),
  DEVDIGEST_RUN_TIMEOUT_S: z.coerce.number().int().min(10).max(3600).default(DEFAULT_RUN_TIMEOUT_S),
});

/**
 * Reads the server's settings from the environment. The only reader of
 * `process.env` in `src/`. Throws an `Error` naming the bad variable.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse({
    DEVDIGEST_API_URL: env.DEVDIGEST_API_URL || undefined,
    DEVDIGEST_RUN_TIMEOUT_S: env.DEVDIGEST_RUN_TIMEOUT_S || undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`Invalid ${issue?.path.join('.') ?? 'environment'}: ${issue?.message ?? 'invalid value'}`);
  }
  return {
    apiUrl: parsed.data.DEVDIGEST_API_URL,
    runTimeoutMs: parsed.data.DEVDIGEST_RUN_TIMEOUT_S * 1000,
    pollIntervalMs: POLL_INTERVAL_MS,
    requestTimeoutMs: REQUEST_TIMEOUT_MS,
  };
}
