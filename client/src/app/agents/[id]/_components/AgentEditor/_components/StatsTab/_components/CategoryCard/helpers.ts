import type { DonutSegment } from "@devdigest/ui";
import type { AgentStats } from "@devdigest/shared";
import { CATEGORY_COLORS, OTHER_CATEGORY, OTHER_COLOR } from "./constants";

/**
 * Donut segments for "findings by category": named categories take the palette
 * in rank order, the summed `other` bucket is always grey. Zero counts are dropped.
 */
export function categorySegments(
  items: AgentStats["findings_by_category"],
  otherLabel: string,
): DonutSegment[] {
  let rank = 0;
  return items
    .filter((it) => it.count > 0)
    .map((it) => {
      if (it.category === OTHER_CATEGORY) return { label: otherLabel, value: it.count, color: OTHER_COLOR };
      const color = CATEGORY_COLORS[rank % CATEGORY_COLORS.length]!;
      rank += 1;
      return { label: it.category, value: it.count, color };
    });
}

/** Integer count for the legend (no currency, no decimals). */
export function formatCount(v: number): string {
  return String(Math.round(v));
}
