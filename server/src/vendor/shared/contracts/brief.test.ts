import { describe, it, expect } from 'vitest';
import { Intent, IntentConfidence, PrIntentRecord, SmartDiffRole } from '../index.js';

describe('Intent schema', () => {
  it('parses with summary and all new optional fields (REQ-4)', () => {
    const result = Intent.parse({
      summary: 'Add authentication middleware',
      in_scope: ['server/middleware.ts'],
      out_of_scope: ['client/'],
      in_scope_paths: ['server/**'],
      out_of_scope_paths: ['client/**'],
      change_type: 'feat',
      acceptance_criteria: ['JWT tokens are validated', 'Expired tokens return 401'],
      confidence: 'high',
      confidence_reasoning: 'PR body is detailed and matches the diff',
      sparse: false,
    });
    expect(result.summary).toBe('Add authentication middleware');
    expect(result.confidence).toBe('high');
    expect(result.sparse).toBe(false);
    expect(result.change_type).toBe('feat');
    expect(result.acceptance_criteria).toHaveLength(2);
    expect(result.in_scope_paths).toEqual(['server/**']);
    expect(result.out_of_scope_paths).toEqual(['client/**']);
  });

  it('parses a minimal Intent (all new fields absent — backward compat)', () => {
    const result = Intent.parse({
      summary: 'Fix typo',
      in_scope: [],
      out_of_scope: [],
    });
    expect(result.summary).toBe('Fix typo');
    expect(result.confidence).toBeUndefined();
    expect(result.change_type).toBeUndefined();
    expect(result.sparse).toBeUndefined();
    expect(result.acceptance_criteria).toBeUndefined();
    expect(result.confidence_reasoning).toBeUndefined();
  });

  it('rejects old field name `intent` (renamed to `summary`)', () => {
    // The old `intent` field is no longer valid
    const result = Intent.safeParse({
      intent: 'Old format',
      in_scope: [],
      out_of_scope: [],
    });
    // fails because `summary` is required
    expect(result.success).toBe(false);
  });

  it('parses Intent with sparse:true and low confidence', () => {
    const result = Intent.parse({
      summary: 'Unknown intent',
      in_scope: [],
      out_of_scope: [],
      sparse: true,
      confidence: 'low',
      acceptance_criteria: [],
      confidence_reasoning: 'PR body is missing',
    });
    expect(result.sparse).toBe(true);
    expect(result.confidence).toBe('low');
    expect(result.acceptance_criteria).toHaveLength(0);
  });

  it('rejects Intent with an invalid confidence value', () => {
    expect(() =>
      Intent.parse({
        summary: 'x',
        in_scope: [],
        out_of_scope: [],
        confidence: 'very-high', // invalid
      }),
    ).toThrow();
  });
});

describe('IntentConfidence enum', () => {
  it('accepts high, medium, low', () => {
    expect(IntentConfidence.parse('high')).toBe('high');
    expect(IntentConfidence.parse('medium')).toBe('medium');
    expect(IntentConfidence.parse('low')).toBe('low');
  });

  it('rejects unknown values', () => {
    expect(() => IntentConfidence.parse('critical')).toThrow();
  });
});

describe('PrIntentRecord', () => {
  it('extends Intent with pr_id', () => {
    const result = PrIntentRecord.parse({
      pr_id: 'abc-123',
      summary: 'Add feature',
      in_scope: ['src/'],
      out_of_scope: [],
      confidence: 'medium',
    });
    expect(result.pr_id).toBe('abc-123');
    expect(result.summary).toBe('Add feature');
    expect(result.confidence).toBe('medium');
  });

  it('requires pr_id', () => {
    expect(() =>
      PrIntentRecord.parse({
        summary: 'x',
        in_scope: [],
        out_of_scope: [],
      }),
    ).toThrow();
  });
});

describe('SmartDiffRole enum (REQ-1)', () => {
  it('accepts new role: tests', () => {
    expect(SmartDiffRole.parse('tests')).toBe('tests');
  });

  it('accepts new role: docs', () => {
    expect(SmartDiffRole.parse('docs')).toBe('docs');
  });

  it('accepts existing roles: core, wiring, boilerplate', () => {
    expect(SmartDiffRole.parse('core')).toBe('core');
    expect(SmartDiffRole.parse('wiring')).toBe('wiring');
    expect(SmartDiffRole.parse('boilerplate')).toBe('boilerplate');
  });

  it('rejects unknown role', () => {
    expect(SmartDiffRole.safeParse('unknown').success).toBe(false);
  });
});
