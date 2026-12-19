import type { CSSProperties } from "react";
import { POPOVER_FLIP_THRESHOLD, POPOVER_GAP, POPOVER_WIDTH } from "./constants";

/** "src/a.ts:12" for one line, "src/a.ts:12-18" for a range. */
export function formatFindingLocation(file: string, startLine: number, endLine: number): string {
  const lines = startLine === endLine ? `${startLine}` : `${startLine}-${endLine}`;

  return `${file}:${lines}`;
}

/** Rationale is markdown; the popover shows a plain two-line preview. */
export function stripMarkdown(text: string): string {
  return text.replace(/\*\*|`/g, "");
}

/**
 * Fixed-position coordinates for the popover, anchored to the trigger: below
 * it (above when there's no room), left-aligned, kept inside the viewport.
 * Fixed + portal so a scroll/overflow-hidden ancestor (the PR list card)
 * can't clip it.
 */
export function calculatePopoverPosition(
  anchor: Pick<DOMRect, "top" | "bottom" | "left">,
  viewport: { width: number; height: number },
): CSSProperties {
  const maxLeft = viewport.width - POPOVER_WIDTH - POPOVER_GAP;
  const left = Math.max(POPOVER_GAP, Math.min(anchor.left, maxLeft));

  const roomBelow = viewport.height - anchor.bottom;
  const shouldFlipAbove = roomBelow < POPOVER_FLIP_THRESHOLD && anchor.top > roomBelow;

  if (shouldFlipAbove) {
    return { left, bottom: viewport.height - anchor.top + POPOVER_GAP };
  }

  return { left, top: anchor.bottom + POPOVER_GAP };
}
