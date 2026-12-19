/* FindingsSummary — per-severity counts that open a findings popover on click.
   Used by the PR list (FINDINGS column, the latest review round) and the PR
   timeline (one run). Renders nothing when there are no findings, so callers
   choose their own empty text. Pure UI over findings the page already has —
   opening it never fetches. */
"use client";

import React from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import type { PrFindingSummary } from "@devdigest/shared";
import { SEVERITIES, countBySeverity, sortBySeverity } from "@/lib/severity";
import { SeverityCounts } from "./SeverityCounts";
import { FindingsPopover } from "./FindingsPopover";
import { calculatePopoverPosition } from "./helpers";
import { styles } from "./styles";

export type FindingsSummaryHeading = "pr" | "run";

export function FindingsSummary({
  findings,
  heading,
}: {
  findings: PrFindingSummary[];
  /** "pr" → "N findings" (PR list), "run" → "N findings in this run" (timeline). */
  heading: FindingsSummaryHeading;
}) {
  const translate = useTranslations("prReview.findingsSummary");

  const popoverId = React.useId();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const [position, setPosition] = React.useState<React.CSSProperties | null>(null);
  const isOpen = position != null;

  const counts = React.useMemo(() => countBySeverity(findings), [findings]);
  const sortedFindings = React.useMemo(() => sortBySeverity(findings), [findings]);

  const closePopover = React.useCallback(() => setPosition(null), []);

  // Close on outside click, Escape, and scroll/resize (a fixed popover would
  // otherwise drift away from its trigger).
  React.useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      const isInside = triggerRef.current?.contains(target) || popoverRef.current?.contains(target);

      if (!isInside) closePopover();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;

      closePopover();
      triggerRef.current?.focus();
    };

    const handleScroll = (event: Event) => {
      // The popover's own list scrolling must not close it.
      if (popoverRef.current?.contains(event.target as Node)) return;

      closePopover();
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", closePopover);

    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", closePopover);
    };
  }, [isOpen, closePopover]);

  if (findings.length === 0) return null;

  const togglePopover = (event: React.MouseEvent) => {
    // The PR list row navigates on click — the counts must only toggle.
    event.stopPropagation();

    if (isOpen) {
      closePopover();
      return;
    }

    const anchor = triggerRef.current!.getBoundingClientRect();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    setPosition(calculatePopoverPosition(anchor, viewport));
  };

  const summary = SEVERITIES.filter((severity) => counts[severity] > 0)
    .map((severity) => translate("summaryItem", { count: counts[severity], severity }))
    .join(", ");

  const headingText =
    heading === "run"
      ? translate("headingRun", { count: findings.length })
      : translate("headingPr", { count: findings.length });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        aria-label={translate("showFindings", { summary })}
        onClick={togglePopover}
        style={styles.getTriggerStyle(isOpen)}
      >
        <SeverityCounts counts={counts} />
      </button>

      {isOpen &&
        createPortal(
          <FindingsPopover
            ref={popoverRef}
            id={popoverId}
            heading={headingText}
            findings={sortedFindings}
            position={position}
          />,
          document.body,
        )}
    </>
  );
}

export default FindingsSummary;
