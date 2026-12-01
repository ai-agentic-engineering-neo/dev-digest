import type { Db } from '../../../db/client.js';
import type { ConventionRepository, ConventionsUnitOfWork } from '../application/ports.js';
import { DrizzleConventionRepository } from './drizzle-convention.repository.js';

export class DrizzleConventionsUnitOfWork implements ConventionsUnitOfWork {
  constructor(private readonly db: Db) {}

  run<T>(work: (repos: { conventions: ConventionRepository }) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work({ conventions: new DrizzleConventionRepository(tx) }));
  }
}
