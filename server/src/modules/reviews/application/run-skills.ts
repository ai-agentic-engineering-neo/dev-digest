import { formatSkillBlock } from '../domain/skill-block.js';
import type { ReviewPromptSkills, RunSkillsRepository, TokenCounter, UsedSkill } from './ports.js';

export interface RunSkillsPrompt {
  /** Skill names, in the agent's order. */
  names: string[];
  /** One formatted block per skill, in the agent's order. */
  blocks: string[];
  /** Tokens of the joined blocks; null when the agent has none. */
  tokens: number | null;
  /** What to snapshot once the run completes. */
  used: UsedSkill[];
}

/** The skills of one run: resolved into prompt blocks, then recorded. */
export class RunSkills {
  constructor(
    private readonly deps: {
      agents: ReviewPromptSkills;
      tokenizer: TokenCounter;
      runs: RunSkillsRepository;
    },
  ) {}

  async load(workspaceId: string, agentId: string): Promise<RunSkillsPrompt> {
    const skills = await this.deps.agents.promptSkillsFor(workspaceId, agentId);
    const blocks = skills.map(formatSkillBlock);
    return {
      names: skills.map((s) => s.name),
      blocks,
      // Joined the way the engine joins them in `## Skills / rules`.
      tokens: blocks.length > 0 ? this.deps.tokenizer.count(blocks.join('\n\n')) : null,
      used: skills.map((s, order) => ({ skillId: s.id, version: s.version, order })),
    };
  }

  async record(workspaceId: string, runId: string, used: UsedSkill[]): Promise<void> {
    if (used.length > 0) await this.deps.runs.record(workspaceId, runId, used);
  }
}
