import { TABS, type TabKey } from "./constants";

/** The editor tab named by `?tab=`; anything unknown opens Config. */
export function toTabKey(value: string | null): TabKey {
  return TABS.find((tb) => tb.key === value)?.key ?? "config";
}
