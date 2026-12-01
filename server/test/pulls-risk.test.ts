import { describe, expect, it } from 'vitest';
import { prRiskScore, riskLabel } from '../src/modules/pulls/index.js';

describe('prRiskScore', () => {
  it('weights findings against the size of the change', () => {
    expect(prRiskScore({ critical: 1, warning: 0, suggestion: 2 }, 400, 100)).toBe(14);
    expect(prRiskScore({ critical: 0, warning: 1, suggestion: 0 }, 300, 100)).toBe(50);
  });

  it('is 0 without findings', () => {
    expect(prRiskScore({ critical: 0, warning: 0, suggestion: 0 }, 120, 30)).toBe(0);
  });
});

describe('riskLabel', () => {
  it('maps the score to a label', () => {
    expect(riskLabel(14)).toBe('low');
    expect(riskLabel(50)).toBe('medium');
    expect(riskLabel(80)).toBe('high');
  });
});
