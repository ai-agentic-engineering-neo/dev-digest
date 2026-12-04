/** Public facade of the skills module: the only file other modules may import. */
import type { Container } from '../../platform/container.js';
import type { AgentSkillBlock } from './ports.js';
import { SkillsService } from './service.js';

export { SkillsService } from './service.js';
export type { AgentSkillBlock, ArchiveReader, SkillStore } from './ports.js';

/** Build the skills use cases from the composition root. */
export function createSkillsService(container: Container): SkillsService {
  return new SkillsService({ store: container.skillsRepo, archive: container.archiveReader });
}

/**
 * The skills that reach an agent's prompt, in link order: only links that are
 * enabled AND whose skill is globally enabled. Used by the review run.
 */
export function loadAgentSkillBlocks(
  container: Container,
  agentId: string,
): Promise<AgentSkillBlock[]> {
  return container.skillsRepo.enabledBlocksForAgent(agentId);
}
