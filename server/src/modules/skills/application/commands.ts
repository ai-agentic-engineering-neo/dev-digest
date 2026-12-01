import { skillNameTaken, skillNotFound } from '../domain/errors.js';
import {
  INITIAL_SKILL_VERSION,
  INITIAL_VERSION_NOTE,
  restoreRevision,
  reviseSkill,
  type Skill,
  type SkillChanges,
  type SkillSource,
  type SkillType,
} from '../domain/skill.js';
import type { SkillRepository, SkillsUnitOfWork } from './ports.js';

export interface CreateSkillCommand {
  workspaceId: string;
  name: string;
  description: string;
  type: SkillType;
  body: string;
  enabled?: boolean;
  /** Defaults to `manual`. */
  source?: SkillSource;
  /** Note of v1; defaults to "Initial version". */
  note?: string;
}

export class CreateSkill {
  constructor(private readonly deps: { uow: SkillsUnitOfWork }) {}

  execute(cmd: CreateSkillCommand): Promise<Skill> {
    return this.deps.uow.run(async ({ skills }) => {
      await skills.lockForWrite(cmd.workspaceId);
      await assertNameFree(skills, cmd.workspaceId, cmd.name);
      const skill = await skills.insert(cmd.workspaceId, {
        name: cmd.name,
        description: cmd.description,
        type: cmd.type,
        source: cmd.source ?? 'manual',
        body: cmd.body,
        enabled: cmd.enabled ?? true,
        version: INITIAL_SKILL_VERSION,
      });
      await skills.addVersion(cmd.workspaceId, skill.id, {
        version: skill.version,
        body: skill.body,
        note: cmd.note ?? INITIAL_VERSION_NOTE,
      });
      return skill;
    });
  }
}

export class UpdateSkill {
  constructor(private readonly deps: { uow: SkillsUnitOfWork }) {}

  execute(cmd: {
    workspaceId: string;
    skillId: string;
    changes: SkillChanges;
    note?: string;
  }): Promise<Skill> {
    return this.deps.uow.run(async ({ skills }) => {
      await skills.lockForWrite(cmd.workspaceId);
      const current = await skills.findById(cmd.workspaceId, cmd.skillId);
      if (!current) throw skillNotFound();
      if (cmd.changes.name !== undefined && cmd.changes.name !== current.name) {
        await assertNameFree(skills, cmd.workspaceId, cmd.changes.name);
      }
      const { changes, snapshot } = reviseSkill(current, cmd.changes, cmd.note);
      if (Object.keys(changes).length === 0) return current;
      const updated = await skills.update(cmd.workspaceId, current.id, changes);
      if (!updated) throw skillNotFound();
      if (snapshot) await skills.addVersion(cmd.workspaceId, current.id, snapshot);
      return updated;
    });
  }
}

export class RestoreSkillVersion {
  constructor(private readonly deps: { uow: SkillsUnitOfWork }) {}

  execute(cmd: { workspaceId: string; skillId: string; version: number }): Promise<Skill> {
    return this.deps.uow.run(async ({ skills }) => {
      await skills.lockForWrite(cmd.workspaceId);
      const current = await skills.findById(cmd.workspaceId, cmd.skillId);
      if (!current) throw skillNotFound();
      const from = await skills.findVersion(cmd.workspaceId, cmd.skillId, cmd.version);
      if (!from) throw skillNotFound('Skill version not found');
      const { changes, snapshot } = restoreRevision(current, from);
      const updated = await skills.update(cmd.workspaceId, current.id, changes);
      if (!updated) throw skillNotFound();
      if (snapshot) await skills.addVersion(cmd.workspaceId, current.id, snapshot);
      return updated;
    });
  }
}

export class DeleteSkill {
  constructor(private readonly deps: { skills: SkillRepository }) {}

  async execute(cmd: { workspaceId: string; skillId: string }): Promise<void> {
    if (!(await this.deps.skills.delete(cmd.workspaceId, cmd.skillId))) throw skillNotFound();
  }
}

async function assertNameFree(
  skills: SkillRepository,
  workspaceId: string,
  name: string,
): Promise<void> {
  if (await skills.findByName(workspaceId, name)) throw skillNameTaken(name);
}
