import { stringify } from 'yaml';
import type { AgentManifestInput, CiFailOn } from '@devdigest/shared';

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'agent';
}

export interface ManifestSource {
  name: string;
  provider: 'openai' | 'anthropic' | 'openrouter';
  model: string;
  systemPrompt: string;
  strategy: 'auto' | 'single-pass' | 'map-reduce';
  ciFailOn: CiFailOn;
}

export function buildManifest(agent: ManifestSource, skillSlugs: string[]): AgentManifestInput {
  return {
    name: agent.name,
    provider: agent.provider,
    model: agent.model,
    system_prompt: agent.systemPrompt,
    skills: skillSlugs,
    strategy: agent.strategy,
    ci_fail_on: agent.ciFailOn,
  };
}

/** YAML text of the manifest; multi-line strings become block scalars. */
export function renderManifestYaml(manifest: AgentManifestInput): string {
  return stringify(manifest, { blockQuote: 'literal', lineWidth: 0 });
}
