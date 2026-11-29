import type { Db } from './client.js';
import type { TxHandle, UnitOfWork } from '../platform/unit-of-work.js';

/** A Drizzle transaction (the `tx` passed to `db.transaction`). */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Anything a repository can run a query on: the pool or an open transaction. */
export type DbOrTx = Db | Tx;

/**
 * Resolve the executor for a repository call: the open transaction when the
 * use case passed one, otherwise the shared pool.
 */
export function executor(db: Db, tx?: TxHandle): DbOrTx {
  return tx ? (tx as unknown as Tx) : db;
}

/** Drizzle-backed UnitOfWork: one `db.transaction` per `run`. */
export class DrizzleUnitOfWork implements UnitOfWork {
  constructor(private readonly db: Db) {}

  run<T>(work: (tx: TxHandle) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(tx as unknown as TxHandle));
  }
}
