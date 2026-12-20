import type { AgentSkill, AgentSkillLink, SetAgentSkillsInput } from '@devdigest/shared';
import { BadRequestError, NotFoundError } from '../../platform/errors.js';
import { findDuplicateIds, toAgentSkillLinks } from './helpers.js';
import type { AgentSkillStore } from './ports.js';
import type { AgentSkillSelection } from './types.js';

export interface AgentSkillsServiceDeps {
  store: AgentSkillStore;
}

/**
 * The agent editor's Skills tab: which skills an agent uses, in what order,
 * and which are switched on for it. A skill reaches the prompt only when it is
 * enabled here AND enabled on the skill itself.
 */
export class AgentSkillsService {
  constructor(private deps: AgentSkillsServiceDeps) {}

  async listAgentSkills(workspaceId: string, agentId: string): Promise<AgentSkill[]> {
    await this.assertAgentExists(workspaceId, agentId);

    return this.deps.store.listAgentSkills(agentId);
  }

  /** Replace the agent's list: array index is the prompt order. */
  async setAgentSkills(
    workspaceId: string,
    agentId: string,
    input: SetAgentSkillsInput,
  ): Promise<AgentSkill[]> {
    await this.assertAgentExists(workspaceId, agentId);

    const selections = input.skills.map((item) => {
      return { skillId: item.skill_id, enabled: item.enabled };
    });
    await this.assertUsableSkills(workspaceId, selections);
    await this.deps.store.replaceAgentSkills(agentId, selections);

    return this.deps.store.listAgentSkills(agentId);
  }

  /** Legacy `skill_ids` form: reorder or replace the set, keeping each skill's enabled flag. */
  async setSkillOrder(
    workspaceId: string,
    agentId: string,
    skillIds: string[],
  ): Promise<AgentSkillLink[]> {
    await this.assertAgentExists(workspaceId, agentId);

    const current = await this.deps.store.listAgentSkills(agentId);
    const enabledBySkillId = new Map(
      current.map((agentSkill) => {
        return [agentSkill.skill.id, agentSkill.enabled];
      }),
    );
    const selections = skillIds.map((skillId) => {
      return { skillId, enabled: enabledBySkillId.get(skillId) ?? true };
    });

    await this.assertUsableSkills(workspaceId, selections);
    await this.deps.store.replaceAgentSkills(agentId, selections);

    return toAgentSkillLinks(agentId, await this.deps.store.listAgentSkills(agentId));
  }

  /** Legacy `skill_id` form: link one skill, appended unless an order is given. */
  async linkSkill(
    workspaceId: string,
    agentId: string,
    skillId: string,
    order?: number,
  ): Promise<AgentSkillLink[]> {
    await this.assertAgentExists(workspaceId, agentId);
    await this.assertUsableSkills(workspaceId, [{ skillId, enabled: true }]);

    const current = await this.deps.store.listAgentSkills(agentId);
    await this.deps.store.linkSkill(agentId, skillId, order ?? current.length);

    return toAgentSkillLinks(agentId, await this.deps.store.listAgentSkills(agentId));
  }

  private async assertAgentExists(workspaceId: string, agentId: string): Promise<void> {
    const hasAgent = await this.deps.store.hasAgent(workspaceId, agentId);

    if (!hasAgent) {
      throw new NotFoundError('Agent not found');
    }
  }

  /** No skill twice, and every skill from this workspace. */
  private async assertUsableSkills(
    workspaceId: string,
    selections: AgentSkillSelection[],
  ): Promise<void> {
    const skillIds = selections.map((selection) => {
      return selection.skillId;
    });

    const duplicateIds = findDuplicateIds(skillIds);
    if (duplicateIds.length > 0) {
      throw new BadRequestError('A skill can be assigned to an agent only once.', {
        duplicate_skill_ids: duplicateIds,
      });
    }

    if (skillIds.length === 0) {
      return;
    }

    const knownIds = new Set(await this.deps.store.findWorkspaceSkillIds(workspaceId, skillIds));
    const unknownIds = skillIds.filter((skillId) => {
      return !knownIds.has(skillId);
    });
    if (unknownIds.length > 0) {
      throw new BadRequestError('Some skills were not found in this workspace.', {
        unknown_skill_ids: unknownIds,
      });
    }
  }
}
