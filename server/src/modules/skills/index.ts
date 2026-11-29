/**
 * Public API of the skills module for other modules (reviews, conventions).
 * Import from here, never from the module's internals.
 */
export {
  preparePromptSkills,
  renderSkillBlock,
  selectPromptSkills,
  skillsLogLine,
  type PromptSkillCandidate,
  type PromptSkills,
} from './domain.js';
export { makeSkillsModule } from './module.js';
export type { InternalCreateSkillInput, SkillsService } from './service.js';
