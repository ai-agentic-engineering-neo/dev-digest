/**
 * Unit-of-work port (onion rule OA-A3): the APPLICATION layer owns transaction
 * boundaries, but must not import Drizzle. A use case asks for a transaction
 * and receives an opaque `TxHandle`, which it only passes on to repository
 * methods. The Drizzle implementation lives in `src/db/tx.ts`; repositories turn
 * the handle back into an executor with `executor(db, tx)`.
 *
 *   return this.uow.run(async (tx) => {
 *     await this.repo.deleteLinks(agentId, tx);
 *     await this.repo.insertLinks(agentId, ids, tx);
 *   });
 *
 * Any throw inside `run` rolls the whole transaction back.
 * Never make network calls (LLM, GitHub) inside `run`: it holds a pooled connection.
 */

declare const txBrand: unique symbol;

/** Opaque transaction handle. Only repositories know what is inside. */
export type TxHandle = { readonly [txBrand]: true };

export interface UnitOfWork {
  run<T>(work: (tx: TxHandle) => Promise<T>): Promise<T>;
}
