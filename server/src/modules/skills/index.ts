/**
 * Public API of the skills module for other modules (reviews). Import from
 * here, never from the module's internals.
 */
export {
  preparePromptSkills,
  renderSkillBlock,
  selectPromptSkills,
  skillsLogLine,
  type PromptSkillCandidate,
  type PromptSkills,
} from './domain.js';
