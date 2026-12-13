/* CompareTile — one compared metric: the old value muted, an arrow, the new value big and coloured,
   and a change chip toned by whether the change is better or worse (the word stays in the DOM for screen readers). */
import React from "react";
import { s } from "./styles";

export interface CompareTileProps {
  label: string;
  oldText: string;
  newText: string;
  color: string;
  change: string | null;
  verdict: "better" | "worse" | "same" | null;
  /** The verdict as a word, read after the change. */
  verdictText?: string;
  sub?: React.ReactNode;
}

export function CompareTile({ label, oldText, newText, color, change, verdict, verdictText, sub }: CompareTileProps) {
  return (
    <div role="group" aria-label={label} style={s.compareTile}>
      <span style={s.tileLabel}>{label}</span>
      <div style={s.tileRow}>
        <span className="mono" style={s.compareOld}>
          {oldText}
        </span>
        <span style={s.compareArrow} aria-hidden="true">
          →
        </span>
        <span className="mono" style={s.tileValue(color)}>
          {newText}
        </span>
        {change && (
          <span style={s.verdictChip(verdict)}>
            {change}
            {verdictText && <span style={s.srOnly}> · {verdictText}</span>}
          </span>
        )}
      </div>
      {sub && <span style={s.tileSub}>{sub}</span>}
    </div>
  );
}
