import { describe, it, expect } from 'vitest';
import { FEATURE_MODELS } from '../index.js';

describe('FEATURE_MODELS', () => {
  it('review_intent default model is google/gemini-2.5-flash (REQ-12)', () => {
    const reviewIntent = FEATURE_MODELS.find((f) => f.id === 'review_intent');
    expect(reviewIntent).toBeDefined();
    expect(reviewIntent?.defaultModel).toBe('google/gemini-2.5-flash');
  });

  it('review_intent default provider is openrouter (REQ-12)', () => {
    const reviewIntent = FEATURE_MODELS.find((f) => f.id === 'review_intent');
    expect(reviewIntent?.defaultProvider).toBe('openrouter');
  });
});
