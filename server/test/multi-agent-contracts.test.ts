import { describe, it, expect } from 'vitest';
import {
  MultiAgentRunRequest,
  AgentEstimatesQuery,
  ConflictTake,
} from '@devdigest/shared';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ids = (n: number) => Array.from({ length: n }, (_, i) => id(i + 1));

describe('multi-agent contracts', () => {
  it('server AC-6: request rejects empty, >8 distinct, >32 entries and non-UUIDs', () => {
    expect(MultiAgentRunRequest.safeParse({ agent_ids: [] }).success).toBe(false);
    expect(MultiAgentRunRequest.safeParse({ agent_ids: ids(9) }).success).toBe(false);
    expect(MultiAgentRunRequest.safeParse({ agent_ids: Array(33).fill(id(1)) }).success).toBe(false);
    expect(MultiAgentRunRequest.safeParse({ agent_ids: ['abc'] }).success).toBe(false);
  });

  it('server AC-6: 9 entries with 8 distinct pass', () => {
    expect(MultiAgentRunRequest.safeParse({ agent_ids: [...ids(8), id(1)] }).success).toBe(true);
  });

  it('server AC-26: estimates query splits a comma list and bounds it', () => {
    const ok = AgentEstimatesQuery.parse({ pr_id: id(99), agent_ids: `${id(1)}, ${id(2)}` });
    expect(ok.agent_ids).toEqual([id(1), id(2)]);
    expect(AgentEstimatesQuery.safeParse({ pr_id: id(99), agent_ids: ids(51).join(',') }).success).toBe(false);
    expect(AgentEstimatesQuery.safeParse({ pr_id: id(99), agent_ids: 'a,b' }).success).toBe(false);
  });

  it('server AC-20: a take parses without any note field', () => {
    const take = ConflictTake.parse({
      agent_id: 'a',
      agent_name: 'A',
      kind: 'not_flagged',
      severity: null,
      title: null,
      findings: [],
    });
    expect('note' in take).toBe(false);
  });
});
