import { isOverAgentLimit } from "@/lib/multi-agent-run";

/** What the Run button shows and allows for `n` checked agents. */
export function pickerRunState(n: number): { count: number; disabled: boolean; overLimit: boolean } {
  const overLimit = isOverAgentLimit(n);
  return { count: n, disabled: n === 0 || overLimit, overLimit };
}
