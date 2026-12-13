/* RunCostBadge — cost (and tokens) of an agent run.
   - compact:  "$0.012"              (PR list COST column)
   - detailed: "$0.014 • 8.2K→1.3K"  (timeline row, verdict banner)
   Missing cost renders "—", never "$0.00". */
import type { CSSProperties } from "react";
import { formatTokenFlow, formatUsd } from "@/lib/format-cost";
import { s } from "./styles";

export type RunCostBadgeVariant = "compact" | "detailed";

export function RunCostBadge({
  variant,
  costUsd,
  tokensIn,
  tokensOut,
  style,
}: {
  variant: RunCostBadgeVariant;
  costUsd?: number | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  style?: CSSProperties;
}) {
  const cost = formatUsd(costUsd);
  const tokens = variant === "detailed" ? formatTokenFlow(tokensIn, tokensOut) : null;

  return (
    <span className="mono tnum" data-testid="run-cost-badge" style={{ ...s.badge(variant), ...style }}>
      {cost}
      {tokens && ` • ${tokens}`}
    </span>
  );
}

export default RunCostBadge;
