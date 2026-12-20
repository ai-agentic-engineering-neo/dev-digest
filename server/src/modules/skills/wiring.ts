import type { Container } from '../../platform/container.js';
import { SkillsRepository } from './repository.js';
import { SkillsService } from './service.js';

export function createSkillsService(container: Container): SkillsService {
  return new SkillsService({ store: new SkillsRepository(container.db) });
}
