import type { EvalRunAllResult } from "@devdigest/shared";

/** One-line summary of a run-all answer: started count plus each skipped agent with its reason key. */
export function runAllSummary(
  result: EvalRunAllResult,
  nameOf: (agentId: string) => string,
): { started: number; skipped: { name: string; reason: EvalRunAllResult["skipped"][number]["reason"] }[] } {
  return {
    started: result.started.length,
    skipped: result.skipped.map((s) => ({ name: nameOf(s.agent_id), reason: s.reason })),
  };
}
