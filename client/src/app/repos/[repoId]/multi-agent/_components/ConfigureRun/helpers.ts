import type { PrMeta } from "@devdigest/shared";
import { isOverAgentLimit } from "@/lib/multi-agent-run";
import { CLOSED_PR_STATUSES, PRESELECT_AGENTS_PARAM, PRESELECT_PR_PARAM } from "./constants";

/** What the run button says (a message key) and allows for `n` checked agents. */
export function runButtonState(n: number): {
  key: "runMany" | "runOne" | "selectAgents";
  count: number;
  disabled: boolean;
  overLimit: boolean;
} {
  const overLimit = isOverAgentLimit(n);
  const key = n === 0 ? "selectAgents" : n === 1 ? "runOne" : "runMany";
  return { key, count: n, disabled: n === 0 || overLimit, overLimit };
}

/** The PRs that can be reviewed: open, with an id (not closed or merged). */
export function openPulls(pulls: PrMeta[]): (PrMeta & { id: string })[] {
  return pulls.filter((p): p is PrMeta & { id: string } => !!p.id && !CLOSED_PR_STATUSES.includes(p.status));
}

/** `?pr=<prId>&agents=<id,…>` → the preselected PR and agents (null when absent). */
export function parsePreselection(params: URLSearchParams): { prId: string | null; agentIds: string[] | null } {
  const agents = params.get(PRESELECT_AGENTS_PARAM);
  return {
    prId: params.get(PRESELECT_PR_PARAM) || null,
    agentIds: agents ? agents.split(",").filter(Boolean) : null,
  };
}

/** The "select all / clear all" button: its label and what a press does. */
export function toggleAll(allIds: string[], checked: string[]): { next: string[]; label: "selectAll" | "clearAll" } {
  const allChecked = allIds.length > 0 && allIds.every((id) => checked.includes(id));
  return allChecked ? { next: [], label: "clearAll" } : { next: allIds, label: "selectAll" };
}
