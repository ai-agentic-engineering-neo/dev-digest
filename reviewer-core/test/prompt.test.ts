/**
 * assemblePrompt — PR description slot (the fix that was missing: the PR body
 * never reached the prompt). Pins rendering, omit-when-empty, untrusted-wrap,
 * truncation, and ordering (before the diff).
 */
import { describe, it, expect } from 'vitest';
import { assemblePrompt, renderSkillBlock, type SkillBlock } from '../src/prompt.js';

function userOf(parts: Parameters<typeof assemblePrompt>[0]): string {
  const { messages } = assemblePrompt(parts);
  return messages[1]!.content;
}

function systemOf(parts: Parameters<typeof assemblePrompt>[0]): string {
  return assemblePrompt(parts).messages[0]!.content;
}

describe('assemblePrompt — shared injection guard (server + CI)', () => {
  const sys = systemOf({ system: 'AGENT-SYS', diff: 'DIFF' });

  it('appends the guard to the agent system prompt', () => {
    expect(sys.startsWith('AGENT-SYS')).toBe(true);
    expect(sys).toMatch(/<untrusted>.*DATA to be analyzed/s);
  });

  it('forbids "intentional/test/demo" claims from descoping the review', () => {
    // The defense that replaced the keyword sanitizer: a general, trusted,
    // language-agnostic rule — not text parsing of untrusted input.
    expect(sys).toMatch(/test fixture|intentional|demo/i);
    expect(sys).toMatch(/never reduce|never .*descope|REPORT it/i);
    expect(sys).toMatch(/any language/i);
  });
});

describe('assemblePrompt — ## PR description', () => {
  it('renders the section (untrusted-wrapped) before the diff when present', () => {
    const { messages, assembly } = assemblePrompt({
      system: 'sys',
      diff: 'DIFF',
      prDescription: 'Adds rate limiting to the public /api endpoints.',
    });
    const user = messages[1]!.content;
    expect(user).toContain('## PR description');
    expect(user).toContain('<untrusted source="pr-description">');
    expect(user).toContain('Adds rate limiting to the public /api endpoints.');
    expect(user.indexOf('## PR description')).toBeLessThan(user.indexOf('## Diff to review'));
    expect(assembly.pr_description).toContain('Adds rate limiting');
  });

  it('omits the section when prDescription is undefined or blank (no behaviour change)', () => {
    expect(userOf({ system: 'sys', diff: 'DIFF' })).not.toContain('## PR description');
    expect(assemblePrompt({ system: 'sys', diff: 'DIFF' }).assembly.pr_description ?? null).toBeNull();
    expect(userOf({ system: 'sys', diff: 'DIFF', prDescription: '   ' })).not.toContain(
      '## PR description',
    );
  });

  it('truncates a huge body to the 4k cap', () => {
    const { assembly } = assemblePrompt({
      system: 'sys',
      diff: 'D',
      prDescription: 'x'.repeat(10_000),
    });
    expect((assembly.pr_description as string).length).toBe(4000);
  });
});

describe('renderSkillBlock — one skill, exactly as the model receives it', () => {
  it('renders heading, description quote line, blank line, body', () => {
    expect(
      renderSkillBlock({ name: 'edge-cases', description: 'Flag X when Y.', body: 'Check things.' }),
    ).toBe('### Skill: edge-cases\n> Flag X when Y.\n\nCheck things.');
  });

  it('omits the description line when description is missing or blank', () => {
    const expected = '### Skill: over-mocking\n\nBody.';
    expect(renderSkillBlock({ name: 'over-mocking', body: 'Body.' })).toBe(expected);
    expect(renderSkillBlock({ name: 'over-mocking', description: '   ', body: 'Body.' })).toBe(expected);
  });

  it('trims surrounding whitespace of description and body', () => {
    expect(renderSkillBlock({ name: 's', description: '  d  ', body: '\n\n b \n' })).toBe(
      '### Skill: s\n> d\n\nb',
    );
  });
});

describe('assemblePrompt — ## Skills / rules', () => {
  const skills: SkillBlock[] = [
    { name: 'uncovered-branches', description: 'Flag changed branches when no test reaches them.', body: 'BODY-ONE' },
    { name: 'edge-cases', body: 'BODY-TWO' },
    { name: 'flaky-tests', description: 'Flag tests when they depend on time.', body: 'BODY-THREE' },
  ];

  it('omits the section when skills are undefined or empty', () => {
    for (const parts of [
      { system: 'sys', diff: 'DIFF' },
      { system: 'sys', diff: 'DIFF', skills: [] },
    ]) {
      const { messages, assembly } = assemblePrompt(parts);
      expect(messages[1]!.content).not.toContain('## Skills / rules');
      expect(messages[1]!.content).not.toContain('### Skill:');
      expect(assembly.skills).toBeNull();
    }
  });

  it('renders each skill as its own ### Skill: block, in the given order', () => {
    const user = userOf({ system: 'sys', diff: 'DIFF', skills });
    expect(user).toContain('## Skills / rules\n### Skill: uncovered-branches');
    expect(user.match(/^### Skill: /gm)).toHaveLength(3);
    const a = user.indexOf('### Skill: uncovered-branches');
    const b = user.indexOf('### Skill: edge-cases');
    const c = user.indexOf('### Skill: flaky-tests');
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
  });

  it('renders the description as a > line, and omits it when empty', () => {
    const user = userOf({ system: 'sys', diff: 'DIFF', skills });
    expect(user).toContain(
      '### Skill: uncovered-branches\n> Flag changed branches when no test reaches them.\n\nBODY-ONE',
    );
    expect(user).toContain('### Skill: edge-cases\n\nBODY-TWO');
  });

  it('does NOT wrap skills in <untrusted> (skills are instructions; trust is set upstream)', () => {
    const { assembly } = assemblePrompt({ system: 'sys', diff: 'DIFF', skills });
    expect(assembly.skills).not.toContain('<untrusted');
    const user = assembly.user;
    const section = user.slice(user.indexOf('## Skills / rules'), user.indexOf('## Diff to review'));
    expect(section).not.toContain('<untrusted');
  });

  it('assembly.skills equals the rendered section body', () => {
    const { assembly } = assemblePrompt({ system: 'sys', diff: 'DIFF', skills });
    expect(assembly.skills).toBe(skills.map(renderSkillBlock).join('\n\n'));
    expect(assembly.user).toContain(`## Skills / rules\n${assembly.skills}`);
  });

  it('sits after the PR description and before memory and the diff', () => {
    const user = userOf({
      system: 'sys',
      diff: 'DIFF',
      task: 'Review PR #1',
      prDescription: 'PR BODY',
      memory: ['MEM'],
      skills,
    });
    const pr = user.indexOf('## PR description');
    const sk = user.indexOf('## Skills / rules');
    const mem = user.indexOf('## Relevant memory');
    const diff = user.indexOf('## Diff to review');
    expect(pr).toBeGreaterThanOrEqual(0);
    expect(pr).toBeLessThan(sk);
    expect(sk).toBeLessThan(mem);
    expect(mem).toBeLessThan(diff);
  });
});
