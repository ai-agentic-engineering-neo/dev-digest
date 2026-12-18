import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { PrRiskBrief } from '@devdigest/shared';
import {
  canonicalFingerprint,
  computeBriefFingerprint,
  createDeadline,
  deriveLatestGeneration,
  staleReasons,
} from '../src/modules/brief/domain/lifecycle.js';
import type { BriefRow, FingerprintInput } from '../src/modules/brief/types.js';

const sha = (t: string): string => createHash('sha256').update(t).digest('hex');
const T = new Date('2026-01-01T00:00:00Z');

const row = (o: Partial<BriefRow>): BriefRow =>
  ({
    prId: 'p', generationId: 'g', status: 'queued', requestedAt: T, startedAt: null,
    finishedAt: null, error: null, leaseActive: true, dbNow: T, brief: null, ...o,
  }) as BriefRow;

describe('AC-29 deriveLatestGeneration', () => {
  it('AC-29 null without generation_id', () => {
    expect(deriveLatestGeneration(row({ generationId: null }))).toBeNull();
  });
  for (const status of ['queued', 'running'] as const) {
    it(`AC-29 expired ${status} -> failed/interrupted, finished_at null`, () => {
      const g = deriveLatestGeneration(row({ status, leaseActive: false, finishedAt: T }));
      expect(g).toMatchObject({ status: 'failed', error: 'interrupted', finished_at: null });
    });
    it(`AC-29 active ${status} stays ${status}`, () => {
      expect(deriveLatestGeneration(row({ status, leaseActive: true }))?.status).toBe(status);
    });
  }
  for (const status of ['succeeded', 'failed'] as const) {
    it(`AC-29 ${status} ignores lease`, () => {
      const g = deriveLatestGeneration(
        row({ status, leaseActive: false, error: status === 'failed' ? 'llm_error' : null, finishedAt: T }),
      );
      expect(g?.status).toBe(status);
      expect(g?.error).toBe(status === 'failed' ? 'llm_error' : null);
      expect(g?.finished_at).toBe(T.toISOString());
    });
  }
});

describe('AC-25 staleReasons', () => {
  const brief = { head_sha: 'a' } as PrRiskBrief;
  const base = { brief, prHeadSha: 'a', storedFingerprint: 'x', currentFingerprint: 'x' };
  it('AC-25 none when brief is null', () => {
    expect(staleReasons({ ...base, brief: null, prHeadSha: 'b', currentFingerprint: 'y' })).toEqual([]);
  });
  it('AC-25 head_changed', () => {
    expect(staleReasons({ ...base, prHeadSha: 'b' })).toEqual(['head_changed']);
  });
  it('AC-25 inputs_changed only when both fingerprints exist and differ', () => {
    expect(staleReasons({ ...base, currentFingerprint: 'y' })).toEqual(['inputs_changed']);
    expect(staleReasons({ ...base, storedFingerprint: null, currentFingerprint: 'y' })).toEqual([]);
    expect(staleReasons({ ...base, currentFingerprint: null })).toEqual([]);
  });
  it('AC-25 both reasons', () => {
    expect(staleReasons({ ...base, prHeadSha: 'b', currentFingerprint: 'y' })).toEqual([
      'head_changed',
      'inputs_changed',
    ]);
  });
});

const fp = (): FingerprintInput => ({
  promptVersion: 'brief-v1', schemaVersion: 1, headSha: 'h', filesHeadSha: 'f',
  intentHeadSha: 'i', title: 't', descriptionExcerpt: 'd', intentGeneratedAt: '2026-01-01T00:00:00Z',
  issueTitles: ['x', 'y'], blastIndexSha: 'b',
  findingStatuses: [{ id: '1', status: 'open' }, { id: '2', status: 'dismissed' }],
  provider: 'openai', model: 'm',
});

describe('AC-26 fingerprint', () => {
  it('AC-26 permutation-invariant over findings', () => {
    const a = fp();
    const b = { ...fp(), findingStatuses: [...a.findingStatuses].reverse() };
    expect(canonicalFingerprint(a)).toBe(canonicalFingerprint(b));
  });
  it('AC-26 permutation-invariant over issue titles', () => {
    expect(canonicalFingerprint({ ...fp(), issueTitles: ['y', 'x'] })).toBe(canonicalFingerprint(fp()));
  });
  it('AC-26 independently built inputs hash equally via computeBriefFingerprint', () => {
    expect(computeBriefFingerprint(fp(), sha)).toBe(computeBriefFingerprint(fp(), sha));
    expect(computeBriefFingerprint(fp(), sha)).toBe(sha(canonicalFingerprint(fp())));
  });
  const mutations: Array<[string, (i: FingerprintInput) => void]> = [
    ['promptVersion', (i) => { i.promptVersion = 'brief-v2'; }],
    ['schemaVersion', (i) => { i.schemaVersion = 2; }],
    ['headSha', (i) => { i.headSha = 'h2'; }],
    ['filesHeadSha', (i) => { i.filesHeadSha = null; }],
    ['intentHeadSha', (i) => { i.intentHeadSha = 'i2'; }],
    ['title', (i) => { i.title = 't2'; }],
    ['descriptionExcerpt', (i) => { i.descriptionExcerpt = 'd2'; }],
    ['descriptionExcerpt null', (i) => { i.descriptionExcerpt = null; }],
    ['intentGeneratedAt', (i) => { i.intentGeneratedAt = '2026-02-01T00:00:00Z'; }],
    ['issueTitles', (i) => { i.issueTitles = ['x', 'z']; }],
    ['blastIndexSha', (i) => { i.blastIndexSha = null; }],
    ['finding status', (i) => { i.findingStatuses[0]!.status = 'accepted'; }],
    ['finding added', (i) => { i.findingStatuses.push({ id: '3', status: 'open' }); }],
    ['provider', (i) => { i.provider = 'anthropic'; }],
    ['model', (i) => { i.model = 'm2'; }],
  ];
  for (const [name, mutate] of mutations) {
    it(`AC-26 changes when ${name} changes`, () => {
      const m = fp();
      mutate(m);
      expect(computeBriefFingerprint(m, sha)).not.toBe(computeBriefFingerprint(fp(), sha));
    });
  }
});

describe('AC-31 deadline', () => {
  it('AC-31 remaining arithmetic and clamp at 0', () => {
    const d = createDeadline(1000, 55000);
    expect(d.atMs).toBe(56000);
    expect(d.remainingMs(1000)).toBe(55000);
    expect(d.remainingMs(50000)).toBe(6000);
    expect(d.remainingMs(56000)).toBe(0);
    expect(d.remainingMs(99999)).toBe(0);
  });
});
