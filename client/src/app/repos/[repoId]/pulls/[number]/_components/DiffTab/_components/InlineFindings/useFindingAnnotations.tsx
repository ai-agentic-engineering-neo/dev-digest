"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SeverityBadge, type Severity } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import type { FileAnnotations } from "@/components/diff-viewer";
import { buildFindingIndex, topSeverity } from "../../helpers";
import { InlineFinding } from "./InlineFinding";

interface Options {
  /** Findings to show inline (relevant, not dismissed; empty when hidden / out of sync). */
  findings: readonly FindingRecord[];
  /** Paths with ≥1 open finding (file dot). */
  openPaths: ReadonlySet<string>;
  closedIds: ReadonlySet<string>;
  onClose: (id: string) => void;
  prId: string;
  repoFullName: string | null;
  headSha: string | null;
}

/** Builds the wordless DiffViewer slots (AD6) from the relevant findings. */
export function useFindingAnnotations(o: Options) {
  const t = useTranslations("prReview.smartDiff");
  const byFile = new Map<string, FindingRecord[]>();
  for (const f of o.findings) byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);

  const card = (f: FindingRecord) => (
    <InlineFinding
      key={f.id}
      finding={f}
      prId={o.prId}
      repoFullName={o.repoFullName}
      headSha={o.headSha}
      onClose={o.onClose}
    />
  );

  const annotationsFor = (file: PrFile): FileAnnotations | undefined => {
    const list = byFile.get(file.path);
    if (!list) return undefined;
    const { byLine, unmatched } = buildFindingIndex(list, file);
    const at = (ln: { kind: string; newNo?: number }) =>
      (ln.kind === "add" || ln.kind === "ctx") && ln.newNo != null ? byLine.get(ln.newNo) : undefined;
    const openUnmatched = unmatched.filter((f) => !o.closedIds.has(f.id));
    return {
      lineTone: (ln) => {
        const sev = topSeverity(at(ln) ?? []);
        return sev;
      },
      lineBadge: (ln) => {
        const sev = topSeverity(at(ln) ?? []);
        return sev ? <SeverityBadge severity={sev as Severity} /> : null;
      },
      afterLine: (ln) => {
        const here = (at(ln) ?? []).filter((f) => !o.closedIds.has(f.id));
        return here.length > 0 ? <>{here.map(card)}</> : null;
      },
      bottom:
        openUnmatched.length > 0 ? (
          <div>
            <div style={{ padding: "8px 12px 0 56px", fontSize: 12, color: "var(--text-muted)" }}>
              {t("unmatchedFindings")}
            </div>
            {openUnmatched.map(card)}
          </div>
        ) : undefined,
    };
  };

  const headerExtraFor = (file: PrFile) =>
    o.openPaths.has(file.path) ? (
      <span
        role="img"
        aria-label={t("fileHasOpenFindings")}
        style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--crit)", flexShrink: 0 }}
      />
    ) : null;

  return { annotationsFor, headerExtraFor };
}
