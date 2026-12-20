import type { Container } from '../../platform/container.js';
import { AgentSkillsService } from './skills-service.js';

export function createAgentSkillsService(container: Container): AgentSkillsService {
  return new AgentSkillsService({ store: container.agentsRepo });
}
