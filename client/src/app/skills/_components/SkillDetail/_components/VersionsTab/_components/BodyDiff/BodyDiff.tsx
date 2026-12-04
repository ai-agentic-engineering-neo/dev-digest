/* BodyDiff — unified line diff between two skill bodies: old/new line
   numbers, removed lines in red with "-", added lines in green with "+". */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { diffLines, diffStats } from "../../helpers";
import { s } from "./styles";

export function BodyDiff({ oldText, newText }: { oldText: string; newText: string }) {
  const t = useTranslations("skills");
  const lines = React.useMemo(() => diffLines(oldText, newText), [oldText, newText]);
  const { added, removed } = diffStats(lines);

  if (added === 0 && removed === 0) return <div style={s.same}>{t("versions.noChanges")}</div>;

  return (
    <div>
      <div style={s.stats}>
        <span style={s.added}>{t("versions.added", { count: added })}</span>
        <span style={s.removed}>{t("versions.removed", { count: removed })}</span>
      </div>
      <div className="mono" style={s.frame} role="table" aria-label={t("versions.diffLabel")}>
        {lines.map((l, i) => (
          <div key={i} role="row" data-kind={l.kind} style={s.row(l.kind)}>
            <span style={s.num}>{l.kind !== "add" ? l.oldNo : ""}</span>
            <span style={s.num}>{l.kind !== "del" ? l.newNo : ""}</span>
            <span style={s.sign(l.kind)}>{l.kind === "add" ? "+" : l.kind === "del" ? "-" : " "}</span>
            <span style={s.text}>{l.text || " "}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
