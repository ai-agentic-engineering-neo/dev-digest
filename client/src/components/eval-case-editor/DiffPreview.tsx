/* DiffPreview — the diff with added and removed lines tinted. Untrusted text: rendered as plain text only. */
import React from "react";
import { DIFF_LINE_BG, DIFF_LINE_COLOR } from "./constants";
import { diffLineKind } from "./helpers";
import { s } from "./styles";

export function DiffPreview({ diff }: { diff: string }) {
  return (
    <pre aria-hidden="true" className="mono" style={s.diffPreview}>
      {diff.split("\n").map((line, i) => {
        const kind = diffLineKind(line);
        return (
          <div key={i} style={s.diffLine(DIFF_LINE_BG[kind], DIFF_LINE_COLOR[kind])}>
            {line === "" ? " " : line}
          </div>
        );
      })}
    </pre>
  );
}
