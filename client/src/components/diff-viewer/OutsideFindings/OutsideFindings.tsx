/* OutsideFindings — a titled block for findings that no diff line can carry. With
   cards hidden it still says how many there are, as they have no line marker. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import { cs } from "../comments";
import { type DiffFindingsApi } from "../findings";

export function OutsideFindings({
  title,
  items,
  findings,
}: {
  title: string;
  items: FindingRecord[];
  findings: DiffFindingsApi;
}) {
  const t = useTranslations("shell");
  if (items.length === 0) return null;
  return (
    <div style={cs.outdatedWrap}>
      <span style={cs.outdatedTitle}>{title}</span>
      {findings.showCards ? (
        items.map((x) => <React.Fragment key={x.id}>{findings.renderCard(x)}</React.Fragment>)
      ) : (
        <span style={cs.hint}>
          {t("diffViewer.findingsOutsideDiffHidden", { count: items.length })}
        </span>
      )}
    </div>
  );
}
