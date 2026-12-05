/* CodeLine — one rendered diff line: gutter number, +/- sign, text, plus the
   hover "+" affordance, any anchored comment threads, an inline composer and
   the agent findings anchored to the line (stripe, label and cards). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SEV } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { FindingCard } from "@/components/findings/FindingCard";
import { commentTargetFor, type CommentThread, type DiffCommentApi, cs } from "../comments";
import { type Line } from "../helpers";
import { s, lineRowFor, lineSignFor, findingStripeFor, findingLabelFor } from "../styles";
import { SEVERITY_LINE_LABEL } from "../constants";
import { mostSevere, openFindings, type DiffFindingApi } from "../findings";
import { CommentThreadView } from "../CommentThreadView";
import { InlineComposer } from "../InlineComposer";

export function CodeLine({
  ln,
  path,
  threads,
  commenting,
  findings,
  findingApi,
}: {
  ln: Line;
  path: string;
  threads: CommentThread[];
  commenting?: DiffCommentApi;
  /** Findings anchored to this line; dismissed ones render muted and do not mark the line. */
  findings?: FindingRecord[];
  findingApi?: DiffFindingApi;
}) {
  const t = useTranslations("shell");
  const [hover, setHover] = React.useState(false);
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
  const showAdd = hover && !!target && !composing;
  const lineFindings = findingApi ? (findings ?? []) : [];
  const severity = mostSevere(openFindings(lineFindings));
  const sevColor = severity ? SEV[severity].c : null;

  return (
    <div
      style={cs.rowWrap}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div style={sevColor ? { ...lineRowFor(ln.kind), ...findingStripeFor(sevColor) } : lineRowFor(ln.kind)}>
        <span className="mono tnum" style={{ ...s.lineNo, position: "relative" }}>
          {showAdd && target && (
            <button
              type="button"
              title="Add a comment on this line"
              aria-label="Add a comment on this line"
              onClick={() => setComposing(true)}
              style={cs.addBtn}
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
        {severity && sevColor && (
          <span style={findingLabelFor(sevColor)}>{t(`diffViewer.findingLabel.${SEVERITY_LINE_LABEL[severity]}`)}</span>
        )}
      </div>

      {findingApi?.showFindings && lineFindings.length > 0 && (
        <div style={s.findingRail}>
          {lineFindings.map((f) => (
            <FindingCard
              key={f.id}
              f={f}
              defaultExpanded
              onAction={(action) => findingApi.onAction(f, action)}
              pending={findingApi.isPending(f.id)}
              repoFullName={findingApi.repoFullName}
              headSha={findingApi.headSha}
            />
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
