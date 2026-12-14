/* helpers.ts — pure helpers of the compare modal: a line diff (LCS) and the config rows. */
import type { Agent, EvalRunDetail, EvalRunSummary } from "@devdigest/shared";

export type DiffLine = { type: "same" | "add" | "del"; text: string };

/** Line-level diff of two texts via longest common subsequence. Plain text only. */
export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText === "" ? [] : oldText.split("\n");
  const b = newText === "" ? [] : newText.split("\n");
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: "same", text: a[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ type: "del", text: a[i++]! });
    } else {
      out.push({ type: "add", text: b[j++]! });
    }
  }
  while (i < a.length) out.push({ type: "del", text: a[i++]! });
  while (j < b.length) out.push({ type: "add", text: b[j++]! });
  return out;
}

export interface ConfigRow {
  key: "model" | "agentVersion" | "strategy" | "datasetVersion" | "trials" | "skills";
  a: string;
  b: string;
  changed: boolean;
}

const skillsText = (r: Pick<EvalRunSummary, "skills">) =>
  r.skills.map((s) => `${s.name} v${s.version}`).join(", ") || "—";

/** Side-by-side configuration of two runs; `changed` marks differing values. */
export function configRows(a: EvalRunSummary, b: EvalRunSummary): ConfigRow[] {
  const rows: Omit<ConfigRow, "changed">[] = [
    { key: "model", a: `${a.provider}/${a.model}`, b: `${b.provider}/${b.model}` },
    { key: "agentVersion", a: `v${a.agent_version}`, b: `v${b.agent_version}` },
    { key: "strategy", a: a.strategy, b: b.strategy },
    { key: "datasetVersion", a: `#${a.dataset_version}`, b: `#${b.dataset_version}` },
    { key: "trials", a: String(a.trials), b: String(b.trials) },
    { key: "skills", a: skillsText(a), b: skillsText(b) },
  ];
  return rows.map((r) => ({ ...r, changed: r.a !== r.b }));
}

export type PromoteState = "enabled" | "current" | "disabled";
export interface PromoteButton {
  runId: string;
  version: number;
  state: PromoteState;
}

const PROMOTABLE = new Set(["succeeded", "partial"]);

/** Promote buttons of the compare footer, in order older, newer. Only finished runs get one;
    identical prompts collapse into the newer run; nothing is enabled until the agent and both runs are known. */
export function promoteButtons(input: {
  older?: EvalRunDetail;
  newer?: EvalRunDetail;
  agent?: Agent;
  agentLoading: boolean;
  agentError: boolean;
  runsLoading?: boolean;
  pending: boolean;
}): PromoteButton[] {
  const { older, newer, agent, agentLoading, agentError, pending, runsLoading } = input;
  const runs = [older, newer].filter((r): r is EvalRunDetail => !!r && PROMOTABLE.has(r.status));
  const sameAsOther = !!older && !!newer && older.system_prompt === newer.system_prompt;
  const shown = sameAsOther ? runs.filter((r) => r === newer) : runs;
  // a run that is still loading (or failed to load) blocks every button, like an unknown agent
  const unknown = agentLoading || agentError || !agent || !!runsLoading || !older || !newer;
  return shown.map((r) => ({
    runId: r.id,
    version: r.agent_version,
    state:
      !unknown && r.system_prompt === agent?.system_prompt
        ? "current"
        : unknown || pending
          ? "disabled"
          : "enabled",
  }));
}

export interface RunConfigDiff {
  key: "provider" | "model" | "strategy";
  run: string;
  current: string;
}

/** Provider, model and strategy where the run's frozen value differs from the agent's current one. */
export function runConfigDiffs(
  run: Pick<EvalRunDetail, "provider" | "model" | "strategy">,
  agent: Pick<Agent, "provider" | "model" | "strategy">,
): RunConfigDiff[] {
  const keys = ["provider", "model", "strategy"] as const;
  return keys
    .filter((k) => String(run[k]) !== String(agent[k]))
    .map((k) => ({ key: k, run: String(run[k]), current: String(agent[k]) }));
}
