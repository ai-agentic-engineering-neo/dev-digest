import { describe, expect, it } from 'vitest';
import { ConfigError, ExternalServiceError } from '../src/platform/errors.js';
import { TimeoutError } from '../src/platform/resilience.js';
import { LLM_MAX_TOKENS } from '../src/modules/brief/constants.js';
import { classifyLlmError, describeLlmFailure } from '../src/modules/brief/generate.js';

// Same shape as reviewer-core's StructuredOutputError (duck-typed by name + finishReason).
function structuredError(finishReason: string | null): Error {
  return Object.assign(new Error('OpenRouter structured output failed schema validation for pr_risk_brief'), {
    name: 'StructuredOutputError',
    finishReason,
  });
}

describe('brief LLM failure classification (EC-39, AC-31)', () => {
  it('output cap is 6000 (reasoning + visible JSON)', () => {
    expect(LLM_MAX_TOKENS).toBe(6000);
  });

  it('truncation (finish_reason=length) is a schema failure, kind "truncated"', () => {
    const err = structuredError('length');
    expect(describeLlmFailure(err)).toBe('truncated');
    expect(classifyLlmError(err)).toBe('llm_schema');
  });

  it('a complete but invalid answer is a schema failure, kind "schema"', () => {
    const err = structuredError('stop');
    expect(describeLlmFailure(err)).toBe('schema');
    expect(classifyLlmError(err)).toBe('llm_schema');
  });

  it('adapter-style ExternalServiceError with raw output is a schema failure; with length it is truncated', () => {
    expect(classifyLlmError(new ExternalServiceError('x', { raw: '{' }))).toBe('llm_schema');
    expect(describeLlmFailure(new ExternalServiceError('x', { raw: '{', finishReason: 'length' }))).toBe('truncated');
  });

  it('provider errors stay llm_error, timeouts and config keep their codes', () => {
    const http = Object.assign(new Error('402 Insufficient credits'), { status: 402 });
    expect(describeLlmFailure(http)).toBe('provider');
    expect(classifyLlmError(http)).toBe('llm_error');
    expect(classifyLlmError(new ExternalServiceError('upstream 502'))).toBe('llm_error');
    expect(classifyLlmError(new TimeoutError(1000))).toBe('llm_timeout');
    expect(classifyLlmError(new ConfigError('no key'))).toBe('no_llm_key');
  });
});
