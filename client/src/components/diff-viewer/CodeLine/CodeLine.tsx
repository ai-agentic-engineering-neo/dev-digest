/* CodeLine — one rendered diff line: gutter number, +/- sign, text, plus the
   hover "+" affordance, any anchored comment threads, and an inline composer. */
"use client";

import React from "react";
import { SEV, Icon } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { commentTargetFor, type CommentThread, type DiffCommentApi, cs } from "../comments";
import { type Line } from "../helpers";
import type { DiffFindingsApi } from "../findings";
import { useTranslations } from "next-intl";
import { s, focusMarker, lineRowFor, lineSignFor, findingLabelFor } from "../styles";
import { CommentThreadView } from "../CommentThreadView";
import { InlineComposer } from "../InlineComposer";

export function CodeLine({
  ln,
  path,
  threads,
  lineFindings,
  commenting,
  findings,
  focused: isTarget = false,
  focusRef,
}: {
  ln: Line;
  path: string;
  threads: CommentThread[];
  lineFindings?: FindingRecord[];
  commenting?: DiffCommentApi;
  findings?: DiffFindingsApi;
  /** The deep-linked line: marked, and `focusRef` is attached to it. */
  focused?: boolean;
  focusRef?: React.Ref<HTMLDivElement>;
}) {
  const t = useTranslations("shell");
  const [hover, setHover] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [composing, setComposing] = React.useState(false);

  if (ln.kind === "hunk") {
    return (
      <div className="mono" style={s.hunk}>
        {ln.text}
      </div>
    );
  }

  const sign = ln.kind === "add" ? "+" : ln.kind === "del" ? "−" : "";
  const target = commenting?.canComment ? commentTargetFor(ln) : null;
  const showAdd = !!target && !composing;
  const addVisible = hover || focused;
  const first = findings ? lineFindings?.[0] : undefined;
  const SevIcon = first ? Icon[SEV[first.severity].icon] : null;

  return (
    // Hover/focus only reveal the "+" button; it is a real button and stays in the tab order.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={isTarget ? focusRef : undefined}
      style={cs.rowWrap}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <div style={lineRowFor(ln.kind, first && SEV[first.severity].c, isTarget)}>
        {isTarget && <span role="img" aria-label={t("diffViewer.focusedLine")} style={focusMarker} />}
        <span className="mono tnum" style={{ ...s.lineNo, position: "relative" }}>
          {showAdd && target && (
            <button
              type="button"
              title="Add a comment on this line"
              aria-label="Add a comment on this line"
              onClick={() => setComposing(true)}
              style={addVisible ? cs.addBtn : { ...cs.addBtn, ...cs.addBtnHidden }}
            >
              +
            </button>
          )}
          {ln.newNo ?? ln.oldNo ?? ""}
        </span>
        <span className="mono" style={lineSignFor(ln.kind)}>
          {sign}
        </span>
        <span className="mono" style={s.lineText}>
          {ln.text || " "}
        </span>
        {first && findings && SevIcon && (
          <span style={findingLabelFor(SEV[first.severity].c)}>
            <SevIcon size={12} />
            {findings.labels.severity[first.severity]}
          </span>
        )}
      </div>

      {findings && findings.show && lineFindings && lineFindings.length > 0 && (
        <div style={s.findingCards}>
          {lineFindings.map((f) => (
            <findings.Card key={f.id} finding={f} />
          ))}
        </div>
      )}

      {commenting &&
        commenting.showComments &&
        threads.map((th) => (
          <CommentThreadView key={th.rootId} thread={th} commenting={commenting} path={path} />
        ))}

      {commenting && composing && target && (
        <InlineComposer
          commenting={commenting}
          path={path}
          line={target.line}
          side={target.side}
          onClose={() => setComposing(false)}
        />
      )}
    </div>
  );
}
