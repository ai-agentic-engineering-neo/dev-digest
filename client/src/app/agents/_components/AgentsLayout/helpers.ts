import type { Agent } from "@devdigest/shared";
import { TABS, type TabKey } from "../AgentEditor/constants";

/** The editor tab named by `?tab=`; anything unknown opens Config. */
export function toTabKey(value: string | null): TabKey {
  return TABS.find((tb) => tb.key === value)?.key ?? "config";
}

/** The agent to show when the URL names none: the held one while it is listed, else the first. */
export function pickAgentId(agents: Agent[] | undefined, held: string | undefined): string | undefined {
  return agents?.some((a) => a.id === held) ? held : agents?.[0]?.id;
}
