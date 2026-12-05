import { describe, expect, it } from 'vitest';
import { latestPerAgent } from '../src/modules/reviews/index.js';

interface Review {
  id: string;
  agentId: string | null;
  createdAt: Date;
  findings: string[];
}

const review = (id: string, agentId: string | null, at: string, findings: string[] = []): Review => ({
  id,
  agentId,
  createdAt: new Date(at),
  findings,
});

const key = (r: Review) => ({ id: r.id, agentId: r.agentId, createdAt: r.createdAt.getTime() });
const ids = (rs: Review[]) => rs.map((r) => r.id);

describe('latestPerAgent', () => {
  it('keeps the newest review of each agent, newest first', () => {
    const items = [
      review('a1', 'A', '2026-01-01T00:00:00Z', ['f1']),
      review('a2', 'A', '2026-01-03T00:00:00Z', ['f2']),
      review('b1', 'B', '2026-01-02T00:00:00Z', ['f3']),
    ];
    expect(ids(latestPerAgent(items, key))).toEqual(['a2', 'b1']);
  });

  it('keeps a newest review with zero findings instead of falling back to an older one', () => {
    const items = [
      review('a1', 'A', '2026-01-01T00:00:00Z', ['old finding']),
      review('a2', 'A', '2026-01-02T00:00:00Z', []),
    ];
    const result = latestPerAgent(items, key);
    expect(ids(result)).toEqual(['a2']);
    expect(result[0]?.findings).toEqual([]);
  });

  it('counts each review without an agent on its own', () => {
    const items = [
      review('n1', null, '2026-01-01T00:00:00Z'),
      review('n2', null, '2026-01-02T00:00:00Z'),
      review('a1', 'A', '2026-01-03T00:00:00Z'),
    ];
    expect(ids(latestPerAgent(items, key))).toEqual(['a1', 'n2', 'n1']);
  });

  it('resolves equal timestamps by id descending', () => {
    const at = '2026-01-01T00:00:00Z';
    const items = [review('r-a', 'A', at), review('r-c', 'A', at), review('r-b', 'A', at)];
    expect(ids(latestPerAgent(items, key))).toEqual(['r-c']);

    const acrossAgents = [review('x-1', 'A', at), review('x-2', 'B', at)];
    expect(ids(latestPerAgent(acrossAgents, key))).toEqual(['x-2', 'x-1']);
  });

  it('does not depend on input order', () => {
    const items = [
      review('a1', 'A', '2026-01-01T00:00:00Z'),
      review('a2', 'A', '2026-01-03T00:00:00Z'),
      review('b1', 'B', '2026-01-02T00:00:00Z'),
      review('b2', 'B', '2026-01-02T00:00:00Z'),
      review('n1', null, '2026-01-04T00:00:00Z'),
    ];
    const expected = ['n1', 'a2', 'b2'];
    expect(ids(latestPerAgent(items, key))).toEqual(expected);
    expect(ids(latestPerAgent([...items].reverse(), key))).toEqual(expected);
    expect(ids(latestPerAgent([items[2]!, items[4]!, items[0]!, items[3]!, items[1]!], key))).toEqual(expected);
  });

  it('returns an empty list for no items', () => {
    expect(latestPerAgent([], key)).toEqual([]);
  });
});
