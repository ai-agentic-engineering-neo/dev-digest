import type { FinishRecord, FrozenRun, ResultRecord } from './types.js';

/**
 * Narrow persistence port of the run executor. Justified as a port: the
 * hermetic snapshot test needs an in-memory fake (REQ-28, REQ-77).
 */
export interface EvalRunStore {
  getRun(runId: string): Promise<FrozenRun | undefined>;
  isCancelled(runId: string): Promise<boolean>;
  saveResult(runId: string, row: ResultRecord): Promise<void>;
  setProgress(runId: string, completed: number): Promise<void>;
  /** Terminal write. A cancelled run stays cancelled (only metrics/cost are filled in). */
  finish(runId: string, rec: FinishRecord): Promise<void>;
}
