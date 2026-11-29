import { describe, expect, it } from 'vitest';
import type { AgentRunSummary } from '@devdigest/shared';
import { AgentStatsService } from '../src/modules/agent-stats/service.js';
import type { AgentStatsRepository } from '../src/modules/agent-stats/ports.js';
import type { RunRow } from '../src/modules/agent-stats/domain.js';

const NOW = new Date('2026-11-29T12:00:00Z');

/** Records the `since` each query got; returns small fixed rows. */
class FakeStatsRepository implements AgentStatsRepository {
  since: Record<string, string> = {};
  recentLimit = 0;
  private note(name: string, since: Date) {
    this.since[name] = since.toISOString();
  }
  async findAgent(workspaceId: string, agentId: string) {
    return workspaceId === 'ws1' && agentId === 'a1' ? { id: 'a1', name: 'Reviewer' } : null;
  }
  async runsSince(_ws: string, _a: string, since: Date): Promise<RunRow[]> {
    this.note('runs', since);
    return [{ ranAt: new Date('2026-11-28T10:00:00Z'), status: 'done', durationMs: 5000, costUsd: 0.02 }];
  }
  async findingOutcomes(_ws: string, _a: string, since: Date) {
    this.note('outcomes', since);
    return { accepted: 1, dismissed: 1 };
  }
  async findingsByCategory(_ws: string, _a: string, since: Date) {
    this.note('categories', since);
    return [{ category: 'security', count: 2 }];
  }
  async findingsBySeverityDay(_ws: string, _a: string, since: Date) {
    this.note('severity', since);
    return [{ day: '2026-11-28', severity: 'CRITICAL', count: 2 }];
  }
  async tracedSkillsSince(_ws: string, _a: string, since: Date) {
    this.note('traced', since);
    return [{ ranAt: new Date('2026-11-28T10:00:00Z'), skills: [{ id: 's1', name: 'secret-leakage-gate' }] }];
  }
  async recentRuns(_ws: string, _a: string, limit: number): Promise<AgentRunSummary[]> {
    this.recentLimit = limit;
    return [];
  }
}

describe('AgentStatsService', () => {
  it('404s for an agent outside the workspace', async () => {
    const service = new AgentStatsService({ repo: new FakeStatsRepository(), clock: () => NOW });
    await expect(service.get('ws2', 'a1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('queries each widget with its window and assembles the payload', async () => {
    const repo = new FakeStatsRepository();
    const stats = await new AgentStatsService({ repo, clock: () => NOW }).get('ws1', 'a1');
    expect(repo.since).toEqual({
      runs: '2026-10-01T00:00:00.000Z',
      outcomes: '2026-10-31T00:00:00.000Z',
      categories: '2026-10-31T00:00:00.000Z',
      severity: '2026-10-19T00:00:00.000Z',
      traced: '2026-10-31T00:00:00.000Z',
    });
    expect(repo.recentLimit).toBe(20);
    expect(stats).toMatchObject({
      agent_id: 'a1',
      runs_30d: 1,
      avg_cost_usd: 0.02,
      avg_duration_ms: 5000,
      accept_rate: 0.5,
      findings_by_category: [{ category: 'security', count: 2 }],
      skills: { traced_runs: 1, items: [{ skill_id: 's1', name: 'secret-leakage-gate', runs: 1, share: 1 }] },
    });
    expect(stats.severity_by_week.at(-1)).toEqual({ week_start: '2026-11-23', critical: 2, warning: 0, suggestion: 0 });
  });
});
