/** A skill that goes into an agent's prompt: linked, enabled for the agent, and enabled itself. */
export interface ActiveSkill {
  name: string;
  description: string;
  body: string;
  version: number;
}
