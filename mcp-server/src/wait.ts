import type { DevDigestApi } from './api.js';
import type { ApiRunSummary } from './api-schemas.js';

export interface WaitOptions {
  waitMs: number;
  intervalMs: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  signal?: AbortSignal | undefined;
  onProgress?: (elapsedMs: number, run: ApiRunSummary | null) => void | Promise<void>;
}

export interface WaitOutcome {
  /** Last seen state of the run; null if it never showed up in the list. */
  run: ApiRunSummary | null;
  /** true when the run reached done/failed/cancelled. */
  finished: boolean;
}

const TERMINAL = new Set(['done', 'failed', 'cancelled']);

export function isTerminal(status: string | null): boolean {
  return status !== null && TERMINAL.has(status);
}

const defaultSleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(done, ms);
    function done() {
      signal?.removeEventListener('abort', done);
      clearTimeout(t);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });

/**
 * Polls GET /pulls/:id/runs until the run is terminal, waitMs elapsed or the caller aborted.
 * It never cancels the run: a cancel does not stop a review on the server anyway.
 */
export async function waitForRun(
  api: DevDigestApi,
  prId: string,
  runId: string,
  opts: WaitOptions,
): Promise<WaitOutcome> {
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? Date.now;
  const start = now();
  let last: ApiRunSummary | null = null;

  for (;;) {
    const runs = await api.listRuns(prId);
    last = runs.find((r) => r.run_id === runId) ?? last;
    if (last && isTerminal(last.status)) return { run: last, finished: true };

    const elapsed = now() - start;
    await opts.onProgress?.(elapsed, last);
    if (opts.signal?.aborted || elapsed + opts.intervalMs > opts.waitMs) {
      return { run: last, finished: false };
    }
    await sleep(opts.intervalMs, opts.signal);
    if (opts.signal?.aborted) return { run: last, finished: false };
  }
}
