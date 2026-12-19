/* FindingsPopover — the list behind a SeverityCounts trigger: severity, title,
   category, file:lines, confidence and a two-line rationale per finding.
   Rendered by FindingsSummary into a portal at a fixed position. */
"use client";

import React from "react";
import { Icon, SeverityBadge, CategoryTag, ConfidenceNum } from "@devdigest/ui";
import type { PrFindingSummary } from "@devdigest/shared";
import { formatFindingLocation, stripMarkdown } from "./helpers";
import { styles } from "./styles";

export const FindingsPopover = React.forwardRef<
  HTMLDivElement,
  { id: string; heading: string; findings: PrFindingSummary[]; position: React.CSSProperties }
>(function FindingsPopover({ id, heading, findings, position }, ref) {
  const headingId = `${id}-heading`;

  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      aria-labelledby={headingId}
      style={styles.getPopoverStyle(position)}
      // A portal still bubbles React events to its React parents — keep clicks
      // inside the popover from reaching a clickable row (the PR list row).
      onClick={(event) => event.stopPropagation()}
    >
      <div id={headingId} style={styles.heading}>
        <Icon.AlertOctagon size={12} aria-hidden />
        {heading}
      </div>

      <ul style={styles.list}>
        {findings.map((finding, index) => {
          const location = formatFindingLocation(finding.file, finding.start_line, finding.end_line);
          const isLast = index === findings.length - 1;

          return (
            <li key={finding.id} style={styles.getItemStyle(isLast)}>
              <div style={styles.titleRow}>
                <SeverityBadge severity={finding.severity} compact />
                <span style={styles.title}>{finding.title}</span>
                <CategoryTag category={finding.category} />
              </div>

              <div style={styles.metaRow}>
                <span className="mono" style={styles.location} title={location}>
                  {location}
                </span>
                <span style={styles.confidence}>
                  <ConfidenceNum value={finding.confidence} />
                </span>
              </div>

              <div style={styles.rationale}>{stripMarkdown(finding.rationale)}</div>
            </li>
          );
        })}
      </ul>
    </div>
  );
});

export default FindingsPopover;
