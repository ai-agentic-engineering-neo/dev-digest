/**
 * Golden pin: the assembled messages must stay byte-identical when prompt
 * logging / section metadata is added. Snapshot was captured BEFORE the change.
 */
import { describe, it, expect } from 'vitest';
import { assemblePrompt, type PromptParts } from '../src/prompt.js';

const FULL: PromptParts = {
  system: 'AGENT-SYS',
  task: "Review PR #1 'x'",
  prDescription: 'PR body ' + 'y'.repeat(4100),
  intent: {
    intent: 'Add login',
    in_scope: ['auth'],
    out_of_scope: ['ui'],
    risk_areas: [{ label: 'session', kind: 'security' }],
    evidence_level: 'high',
  },
  skills: ['skill A body', 'skill B body'],
  memory: ['mem 1', 'mem 2'],
  repoMap: 'map line',
  specs: ['spec one', 'spec two'],
  callers: 'caller digest',
  diff: '@@ -1 +1 @@\n-a\n+b',
};

describe('assemblePrompt golden messages', () => {
  it('full prompt', () => {
    expect(assemblePrompt(FULL).messages).toMatchSnapshot();
  });
  it('minimal prompt', () => {
    expect(assemblePrompt({ system: 'S', diff: 'D' }).messages).toMatchSnapshot();
  });
});
