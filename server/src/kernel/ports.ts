/**
 * Generic, cross-module ports. Module-specific ports live in each module's
 * `application/ports.ts`. Implementations live in `platform/` / `adapters/`
 * and are wired by module `index.ts` files or `src/composition.ts`.
 */

export interface Clock {
  now(): Date;
}

export interface Logger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

/** Durable background jobs (JobRunner). `enqueue` throws for an unregistered kind. */
export interface JobQueue {
  enqueue(workspaceId: string, kind: string, payload: unknown): Promise<{ id: string }>;
}

/** Live run events (SSE run bus). */
export interface RunEvents {
  publish(runId: string, kind: string, msg: string, data?: unknown): void;
  isCancelled(runId: string): boolean;
  complete(runId: string): void;
}

/** Transaction boundary: `work` gets repositories bound to one transaction. */
export interface UnitOfWork<R> {
  run<T>(work: (repos: R) => Promise<T>): Promise<T>;
}
