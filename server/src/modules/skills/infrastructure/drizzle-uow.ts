import type { Db } from '../../../db/client.js';
import type { SkillRepository, SkillsUnitOfWork } from '../application/ports.js';
import { DrizzleSkillRepository } from './drizzle-skill.repository.js';

export class DrizzleSkillsUnitOfWork implements SkillsUnitOfWork {
  constructor(private readonly db: Db) {}

  run<T>(work: (repos: { skills: SkillRepository }) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work({ skills: new DrizzleSkillRepository(tx) }));
  }
}
