import type { DevDigestApi } from '../api/client.js';
import type { ToolResults } from './result.js';

/** What every tool registration receives (built in server.ts, the composition root). */
export interface ToolDeps {
  api: DevDigestApi;
  apiUrl: string;
  results: ToolResults;
  now: () => number;
  /** Resolves after `ms`, or early when `signal` aborts (never rejects). */
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}
