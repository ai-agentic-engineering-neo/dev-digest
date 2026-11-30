/* SmartDiffGroup — one role group on the Files changed tab: a sticky, collapsible
   header (label, files-with-findings counter, file count) over a DiffViewer. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import {
  DiffViewer,
  NO_FINDINGS_DOT_CLASS,
  SEVERITY_DOT_CLASS,
  type DiffCommentApi,
  type DiffFindingApi,
} from "@/components/diff-viewer";
import type { RenderGroup } from "../../helpers";

export function SmartDiffGroup({
  label,
  group,
  showCounter,
  stickyTop,
  commenting,
  findings,
}: {
  label: string;
  group: RenderGroup;
  showCounter: boolean;
  stickyTop: number;
  commenting: DiffCommentApi;
  findings: DiffFindingApi;
}) {
  const t = useTranslations("prReview");
  const [open, setOpen] = useState(group.defaultOpen);

  return (
    <section className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        disabled={group.files.length === 0}
        onClick={() => setOpen((o) => !o)}
        className="sticky z-[4] flex w-full items-center gap-2.5 rounded-md border border-border bg-bg-primary px-3 py-2 text-left disabled:cursor-default"
        // fua-allow: FUA-S2 runtime-measured sticky offset below the PR header
        style={{ top: stickyTop }}
      >
        <Icon.ChevronRight
          size={13}
          className={open ? "rotate-90 text-text-muted transition-transform" : "text-text-muted transition-transform"}
        />
        <span className="text-[13px] font-semibold text-text-primary">{label}</span>
        <span className="ml-auto flex items-center gap-3">
          {showCounter && (
            <span
              className="tnum inline-flex items-center gap-1.5 text-xs text-text-secondary"
              title={t("smartDiff.filesWithFindings", { count: group.filesWithFindings })}
            >
              <span
                className={`inline-block size-2 rounded-full ${group.severity ? SEVERITY_DOT_CLASS[group.severity] : NO_FINDINGS_DOT_CLASS}`}
              />
              {group.filesWithFindings}
            </span>
          )}
          <span className="text-xs text-text-muted">{t("smartDiff.filesCount", { count: group.files.length })}</span>
        </span>
      </button>
      {open && group.files.length > 0 && (
        <div className="mt-2.5">
          <DiffViewer files={group.files} commenting={commenting} findings={findings} />
        </div>
      )}
    </section>
  );
}
