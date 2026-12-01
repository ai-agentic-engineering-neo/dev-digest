import type { Clock } from '../../../kernel/ports.js';
import { skillNotFound } from '../domain/errors.js';
import type { Skill, SkillVersion } from '../domain/skill.js';
import { fraction, statsWindowStart, summarizeFindings, type FindingTally } from '../domain/stats.js';
import type { SkillRepository, SkillStatsReadModel, TokenCounter } from './ports.js';

export interface SkillOverview {
  skill: Skill;
  usedByCount: number;
  pullRate: number | null;
  acceptRate: number | null;
}

export interface SkillUsageStats {
  usedBy: { id: string; name: string }[];
  pullRate: number | null;
  acceptRate: number | null;
  findings: number;
  findingsByCategory: { category: string; count: number }[];
}

export class ListSkills {
  constructor(
    private readonly deps: { skills: SkillRepository; stats: SkillStatsReadModel; clock: Clock },
  ) {}

  async execute({ workspaceId }: { workspaceId: string }): Promise<SkillOverview[]> {
    const since = statsWindowStart(this.deps.clock.now());
    const [skills, usedBy, pulls, tallies] = await Promise.all([
      this.deps.skills.list(workspaceId),
      this.deps.stats.usedByCounts(workspaceId),
      this.deps.stats.pullCounts(workspaceId, since),
      this.deps.stats.findingTallies(workspaceId, since),
    ]);
    const agentsBySkill = new Map(usedBy.map((u) => [u.skillId, u.agents]));
    const pullsBySkill = new Map(pulls.map((p) => [p.skillId, p]));
    const talliesBySkill = new Map<string, FindingTally[]>();
    for (const tally of tallies) {
      const list = talliesBySkill.get(tally.skillId) ?? [];
      list.push(tally);
      talliesBySkill.set(tally.skillId, list);
    }
    return skills.map((skill) => {
      const pull = pullsBySkill.get(skill.id);
      return {
        skill,
        usedByCount: agentsBySkill.get(skill.id) ?? 0,
        pullRate: pull ? fraction(pull.pulled, pull.runs) : null,
        acceptRate: summarizeFindings(talliesBySkill.get(skill.id) ?? []).acceptRate,
      };
    });
  }
}

export class GetSkill {
  constructor(private readonly deps: { skills: SkillRepository }) {}

  async execute(query: { workspaceId: string; skillId: string }): Promise<Skill> {
    const skill = await this.deps.skills.findById(query.workspaceId, query.skillId);
    if (!skill) throw skillNotFound();
    return skill;
  }
}

export class ListSkillVersions {
  constructor(private readonly deps: { skills: SkillRepository }) {}

  async execute(query: { workspaceId: string; skillId: string }): Promise<SkillVersion[]> {
    const skill = await this.deps.skills.findById(query.workspaceId, query.skillId);
    if (!skill) throw skillNotFound();
    return this.deps.skills.listVersions(query.workspaceId, query.skillId);
  }
}

export class GetSkillStats {
  constructor(
    private readonly deps: { skills: SkillRepository; stats: SkillStatsReadModel; clock: Clock },
  ) {}

  async execute({ workspaceId, skillId }: { workspaceId: string; skillId: string }): Promise<SkillUsageStats> {
    const skill = await this.deps.skills.findById(workspaceId, skillId);
    if (!skill) throw skillNotFound();
    const since = statsWindowStart(this.deps.clock.now());
    const [usedBy, pulls, tallies] = await Promise.all([
      this.deps.stats.usedBy(workspaceId, skillId),
      this.deps.stats.pullCounts(workspaceId, since, skillId),
      this.deps.stats.findingTallies(workspaceId, since, skillId),
    ]);
    const pull = pulls.find((p) => p.skillId === skillId);
    const findings = summarizeFindings(tallies);
    return {
      usedBy,
      pullRate: pull ? fraction(pull.pulled, pull.runs) : null,
      acceptRate: findings.acceptRate,
      findings: findings.total,
      findingsByCategory: findings.byCategory,
    };
  }
}

/** Token count for the editor, with the same tokenizer the run trace uses. */
export class CountTokens {
  constructor(private readonly deps: { tokenizer: TokenCounter }) {}

  execute({ text }: { text: string }): { tokens: number } {
    return { tokens: this.deps.tokenizer.count(text) };
  }
}
