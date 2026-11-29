import type { Agent } from "@devdigest/shared";

/** The agent fields the Config form edits. */
export type AgentFields = Pick<
  Agent,
  | "name"
  | "description"
  | "provider"
  | "model"
  | "system_prompt"
  | "strategy"
  | "ci_fail_on"
  | "repo_intel"
  | "enabled"
>;

export function toFields(a: Agent): AgentFields {
  return {
    name: a.name,
    description: a.description,
    provider: a.provider,
    model: a.model,
    system_prompt: a.system_prompt,
    strategy: a.strategy,
    ci_fail_on: a.ci_fail_on,
    repo_intel: a.repo_intel,
    enabled: a.enabled,
  };
}

/** After a save: drop the edits that were submitted, keep what changed while the request was running. */
export function dropSubmitted(draft: Partial<AgentFields>, submitted: Partial<AgentFields>): Partial<AgentFields> {
  const keys = Object.keys(draft) as (keyof AgentFields)[];
  return Object.fromEntries(keys.filter((k) => draft[k] !== submitted[k]).map((k) => [k, draft[k]]));
}
