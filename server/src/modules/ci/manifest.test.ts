import { describe, it, expect } from 'vitest';
import { parse } from 'yaml';
import { AgentManifest } from '@devdigest/shared';
import { buildManifest, renderManifestYaml, slugify } from './manifest.js';

const agent = {
  name: 'Security Reviewer',
  provider: 'openrouter' as const,
  model: 'deepseek/deepseek-v4-flash',
  systemPrompt: 'Line one\nLine two: with colon',
  strategy: 'auto' as const,
  ciFailOn: 'warning' as const,
};

describe('manifest', () => {
  it('renders YAML that validates against AgentManifest and carries the agent fields', () => {
    const parsed = AgentManifest.safeParse(
      parse(renderManifestYaml(buildManifest(agent, ['a', 'b']))),
    );
    // REQ-08: valid manifest.
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    // Fields carried over, including the multi-line prompt and current gate.
    expect(parsed.data).toMatchObject({
      name: 'Security Reviewer',
      model: 'deepseek/deepseek-v4-flash',
      system_prompt: 'Line one\nLine two: with colon',
      skills: ['a', 'b'],
      ci_fail_on: 'warning',
    });
  });

  it('renders an empty skills list when the agent has none', () => {
    const parsed = AgentManifest.parse(parse(renderManifestYaml(buildManifest(agent, []))));
    // REQ-09.
    expect(parsed.skills).toEqual([]);
  });

  it('slugifies names with a fallback', () => {
    // Lowercase, dashes, trimmed; empty falls back to "agent".
    expect(slugify('  Secret Leakage / Gate! ')).toBe('secret-leakage-gate');
    expect(slugify('***')).toBe('agent');
  });
});
