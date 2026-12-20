import { describe, it, expect } from 'vitest';
import { columnStatus, distinctIds, totalCost, totalDuration } from '../src/modules/multi-agent/domain.js';

describe('distinctIds', () => {
  it('keeps first-seen order', () => {
    expect(distinctIds(['b', 'a', 'b', 'c', 'a'])).toEqual(['b', 'a', 'c']);
  });
});

describe('columnStatus', () => {
  it('passes running, failed and cancelled through', () => {
    expect(columnStatus({ status: 'running' }, false)).toBe('running');
    expect(columnStatus({ status: 'failed' }, false)).toBe('failed');
    expect(columnStatus({ status: 'cancelled' }, false)).toBe('cancelled');
  });
  it('is done only with a review', () => {
    expect(columnStatus({ status: 'done' }, true)).toBe('done');
  });
  it('is deleted when the run is gone', () => {
    expect(columnStatus(undefined, false)).toBe('deleted');
  });
  it('is deleted when a done run lost its review', () => {
    expect(columnStatus({ status: 'done' }, false)).toBe('deleted');
  });
  it('treats an unknown or null status as failed', () => {
    expect(columnStatus({ status: null }, false)).toBe('failed');
    expect(columnStatus({ status: 'weird' }, false)).toBe('failed');
  });
});

describe('totalCost', () => {
  it('sums the known costs of done columns', () => {
    expect(
      totalCost([
        { status: 'done', cost_usd: 0.06 },
        { status: 'failed', cost_usd: null },
        { status: 'done', cost_usd: 0.05 },
      ]),
    ).toBe(0.11);
  });
  it('is null when nothing is known', () => {
    expect(totalCost([{ status: 'done', cost_usd: null }, { status: 'running', cost_usd: null }])).toBeNull();
  });
});

describe('totalDuration', () => {
  it('is the longest ended column', () => {
    expect(
      totalDuration([
        { status: 'done', duration_ms: 8200 },
        { status: 'failed', duration_ms: 7400 },
        { status: 'running', duration_ms: null },
      ]),
    ).toBe(8200);
  });
  it('is null when nothing ended', () => {
    expect(totalDuration([{ status: 'running', duration_ms: null }])).toBeNull();
  });
});
