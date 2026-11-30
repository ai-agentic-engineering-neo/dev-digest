import { describe, it, expect, vi } from 'vitest';
import { assemblePrompt, type PromptBuiltEvent } from '@devdigest/reviewer-core';
import { loadConfig } from '../src/platform/config.js';
import {
  buildStandardEntry, buildVerboseEntry, makePromptLogHook, correlationId,
} from '../src/modules/reviews/prompt-log.js';

const CANARIES = ['CANARY_DIFF_sk_live_9', 'CANARY_SPEC_https://x.io/p?token=abc', 'CANARY_SKILL', 'CANARY_INSTR'];

function event(over: Partial<PromptBuiltEvent> = {}): PromptBuiltEvent {
  const { meta } = assemblePrompt({
    system: CANARIES[3]!, diff: CANARIES[0]!, specs: [CANARIES[1]!], skills: [CANARIES[2]!],
    prDescription: 'x'.repeat(5000), task: 'T',
  });
  return { phase: 'review', chunkIndex: 0, model: 'gpt-4.1', durationMs: 3, meta, ...over };
}

function recorder() {
  const calls: { level: string; obj: Record<string, unknown>; msg?: string }[] = [];
  const mk = (level: string) => (obj: Record<string, unknown>, msg?: string) => { calls.push({ level, obj, msg }); };
  return { calls, logger: { info: mk('info'), debug: mk('debug') } };
}

describe('standard entry', () => {
  it('has exactly the allowlisted keys', () => {
    expect(Object.keys(buildStandardEntry('run-1', event())).sort()).toEqual([
      'correlationId', 'durationMs', 'event', 'model', 'promptChars', 'sectionCount',
      'systemChars', 'tokensEstimateMethod', 'tokensEstimated', 'userChars',
    ]);
  });
  it('model and sizes come from the request/meta; tokens are labelled estimates', () => {
    const e = event({ model: 'anthropic/claude-sonnet-4.5' });
    const out = buildStandardEntry('run-1', e);
    expect(out.model).toBe('anthropic/claude-sonnet-4.5');
    expect(out.promptChars).toBe(e.meta.promptChars);
    expect(out.tokensEstimated).toBe(Math.ceil(e.meta.promptChars / 4));
    expect(out.tokensEstimateMethod).toBe('chars/4');
  });
  it('rejects odd model/run ids instead of logging them', () => {
    const out = buildStandardEntry('bad id\nCANARY', event({ model: 'm odel with secret=1' }));
    expect(out.model).toBe('invalid_model_id');
    expect(out.correlationId).toBe('invalid_id:review:0');
  });
});

describe('correlation id', () => {
  it('distinguishes phase and chunk', () => {
    expect(correlationId('r1', { phase: 'map', chunkIndex: 2 })).toBe('r1:map:2');
    expect(correlationId('r1', { phase: 'review', chunkIndex: 0 })).toBe('r1:review:0');
  });
});

describe('verbose entry', () => {
  it('lists sections with sizes/status/reason and no content', () => {
    const v = buildVerboseEntry('r1', event());
    const secs = v.sections as Record<string, unknown>[];
    expect(secs.find((s) => s.name === 'pr_description')).toMatchObject({ status: 'truncated', reason: 'max_chars' });
    expect(secs.find((s) => s.name === 'diff')).toMatchObject({ source: 'pull_request', status: 'included' });
    for (const s of secs) {
      expect(Object.keys(s).every((k) => ['name','source','order','chars','tokensEstimated','status','reason'].includes(k))).toBe(true);
    }
  });
});

describe('hook', () => {
  it('standard mode: info only, no debug sections', () => {
    const r = recorder();
    makePromptLogHook(r.logger, 'run-1', false)(event());
    expect(r.calls.map((c) => c.level)).toEqual(['info']);
  });
  it('verbose mode: adds a debug sections entry sharing the correlationId', () => {
    const r = recorder();
    makePromptLogHook(r.logger, 'run-1', true)(event());
    expect(r.calls.map((c) => c.obj.event)).toEqual(['prompt.assembled', 'prompt.sections']);
    expect(r.calls[0]!.obj.correlationId).toBe(r.calls[1]!.obj.correlationId);
  });
  it('no canary appears in any log output, in either mode', () => {
    for (const verbose of [false, true]) {
      const r = recorder();
      makePromptLogHook(r.logger, 'run-1', verbose)(event());
      const dump = JSON.stringify(r.calls);
      for (const c of CANARIES) expect(dump).not.toContain(c);
    }
  });
  it('logger failure: never throws and never logs the error text', () => {
    const calls: unknown[] = [];
    let n = 0;
    const logger = {
      info: (o: Record<string, unknown>) => { if (n++ === 0) throw new Error(`CANARY_ERR ${CANARIES[0]}`); calls.push(o); },
      debug: vi.fn(),
    };
    expect(() => makePromptLogHook(logger, 'run-1', true)(event())).not.toThrow();
    expect(JSON.stringify(calls)).not.toMatch(/CANARY/);
    expect(calls).toEqual([{ event: 'prompt.log_failed' }]);
  });
  it('missing logger is a no-op', () => {
    expect(() => makePromptLogHook(undefined, 'r', true)(event())).not.toThrow();
  });
});

describe('config.promptLogVerbose', () => {
  const base = { DATABASE_URL: 'postgres://x/y' };
  const cfg = (env: Record<string, string>) => loadConfig({ ...base, ...env } as NodeJS.ProcessEnv).promptLogVerbose;
  it('is off by default', () => expect(cfg({ NODE_ENV: 'development' })).toBe(false));
  it('is on only for development + loopback + flag', () => {
    expect(cfg({ NODE_ENV: 'development', PROMPT_LOG_VERBOSE: 'true' })).toBe(true);
    expect(cfg({ NODE_ENV: 'development', PROMPT_LOG_VERBOSE: 'true', API_HOST: 'localhost' })).toBe(true);
  });
  it('is forced off in production and test even when the flag is set', () => {
    expect(cfg({ NODE_ENV: 'production', PROMPT_LOG_VERBOSE: 'true' })).toBe(false);
    expect(cfg({ NODE_ENV: 'test', PROMPT_LOG_VERBOSE: 'true' })).toBe(false);
  });
  it('is forced off when the API is bound beyond loopback (remote dev deployment)', () => {
    expect(cfg({ NODE_ENV: 'development', PROMPT_LOG_VERBOSE: 'true', API_HOST: '0.0.0.0' })).toBe(false);
  });
  it('ignores non-"true" values', () => {
    expect(cfg({ NODE_ENV: 'development', PROMPT_LOG_VERBOSE: '1' })).toBe(false);
  });
});
