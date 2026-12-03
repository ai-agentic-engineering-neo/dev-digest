"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment } from "@/lib/hooks/reviews";
import { useSmartDiff } from "@/lib/hooks/core";
import { notify } from "@/lib/toast";
import type { PrFile } from "@devdigest/shared";
import type { ReviewRecord } from "@devdigest/shared";
import { OrderToggle } from "./_components/OrderToggle";
import { SmartDiffView } from "./_components/SmartDiffView";
import { useFindingAnnotations } from "./_components/InlineFindings";
import { useDiffUiState } from "./useDiffUiState";
import { useRevisionRetry } from "./useRevisionRetry";
import {
  isVisibleInline,
  joinGroups,
  openFilesByGroup,
  openFindingPaths,
  revisionMatches,
  selectRelevantFindings,
} from "./helpers";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  /** Reviews of the PR (`usePrReviews`) — the single source of inline finding state. */
  runs?: ReviewRecord[];
  /** Head SHA of the PR as currently known (rendered revision). */
  headSha?: string | null;
  repoFullName?: string | null;
}

export function DiffTab({ prId, filesCount, files, canComment, runs, headSha, repoFullName }: DiffTabProps) {
  const t = useTranslations("prReview.smartDiff");
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const ui = useDiffUiState();
  const smart = useSmartDiff(prId, headSha);
  const smartDiff = smart.data;

  const inSync = revisionMatches(smartDiff?.head_sha, headSha);
  useRevisionRetry({ prId, loaded: !!smartDiff, inSync, refetchSmartDiff: smart.refetch });
  const outOfSync = !!smartDiff && !inSync;
  const useSmartOrder = ui.order === "smart" && !!smartDiff && inSync;
  // Toggle + eyebrow follow the order actually rendered when Smart can't be shown
  // (mismatch / error); while loading they keep the user's choice.
  const smartUnavailable = outOfSync || smart.isError;
  const shownOrder = smartUnavailable ? "original" : ui.order;

  const findings = inSync
    ? selectRelevantFindings(runs, headSha, new Set(files.map((f) => f.path)))
    : [];
  const visibleFindings = findings.filter(isVisibleInline);
  const commentCount = comments?.length ?? 0;
  const toggleCount = commentCount + visibleFindings.length;

  const { annotationsFor, headerExtraFor } = useFindingAnnotations({
    findings: ui.visible ? visibleFindings : [],
    openPaths: openFindingPaths(findings),
    closedIds: ui.closedIds,
    onClose: ui.closeFinding,
    prId: prId ?? "",
    repoFullName: repoFullName ?? null,
    headSha: headSha ?? null,
  });

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments: ui.visible,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        ui.setVisible(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : "Couldn't post the comment to GitHub.");
        throw err;
      }
    },
  };

  const joined = useSmartOrder ? joinGroups(smartDiff.groups, files) : [];
  const additions = files.reduce((n, f) => n + (f.additions ?? 0), 0);
  const deletions = files.reduce((n, f) => n + (f.deletions ?? 0), 0);

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <OrderToggle value={shownOrder} onChange={ui.setOrder} smartDisabled={smartUnavailable} />
            {toggleCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={ui.visible ? "EyeOff" : "Eye"}
                onClick={() => ui.setVisible(!ui.visible)}
              >
                {t(ui.visible ? "hideAll" : "showAll", { count: toggleCount })}
              </Button>
            )}
          </div>
        }
      >
        {t(shownOrder === "smart" ? "eyebrow" : "originalEyebrow")} · {t("stats", { files: filesCount, additions, deletions })}
      </SectionLabel>
      {outOfSync && (
        <div role="status" style={{ margin: "0 0 10px", fontSize: 13, color: "var(--text-secondary)" }}>
          {t(smartDiff.head_sha == null ? "unprovenRevision" : "outOfSync")}
        </div>
      )}
      {useSmartOrder ? (
        <SmartDiffView
          groups={joined}
          openCounts={openFilesByGroup(joined, findings)}
          openGroups={ui.openGroups}
          onToggleGroup={ui.toggleGroup}
          fileOpen={ui.fileOpen}
          onFileOpenChange={(path, open) => ui.setFilesOpen([path], open)}
          onSetAllFiles={ui.setFilesOpen}
          commenting={commenting}
          annotationsFor={annotationsFor}
          headerExtraFor={headerExtraFor}
        />
      ) : (
        <DiffViewer
          files={files}
          commenting={commenting}
          annotationsFor={annotationsFor}
          headerExtraFor={headerExtraFor}
        />
      )}
    </section>
  );
}
