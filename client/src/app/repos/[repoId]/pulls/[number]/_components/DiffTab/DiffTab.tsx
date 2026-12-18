"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { SectionLabel, Button, Icon } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type FileAnnotations } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment } from "@/lib/hooks/reviews";
import { useSmartDiff } from "@/lib/hooks/core";
import { notify } from "@/lib/toast";
import type { PrFile } from "@devdigest/shared";
import type { ReviewRecord } from "@devdigest/shared";
import { OrderToggle } from "./_components/OrderToggle";
import { SmartDiffView } from "./_components/SmartDiffView";
import { useFindingAnnotations } from "./_components/InlineFindings";
import { useDiffUiState } from "./useDiffUiState";
import { useBriefDeepLink } from "./useBriefDeepLink";
import { useRevisionRetry } from "./useRevisionRetry";
import { useReviewTokens } from "./useReviewTokens";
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

/** Own component: the router is only needed (and only mounted in the app) once a brief link is open. */
function BackToBrief({ label }: { label: string }) {
  const router = useRouter();
  const route = useParams<{ repoId: string; number: string }>();
  const back = () =>
    router.push(`/repos/${encodeURIComponent(route.repoId)}/pulls/${encodeURIComponent(route.number)}?tab=overview`);
  return (
    <Button kind="ghost" size="sm" onClick={back}>
      {label}
    </Button>
  );
}

export function DiffTab({ prId, filesCount, files, canComment, runs, headSha, repoFullName }: DiffTabProps) {
  const t = useTranslations("prReview.smartDiff");
  const tBrief = useTranslations("prReview.overview.brief");
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const ui = useDiffUiState();
  const smart = useSmartDiff(prId, headSha);
  const smartDiff = smart.data;
  const tokens = useReviewTokens(runs);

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
  const findingsCount = visibleFindings.length;
  // The findings toggle exists only in Smart order, and only when there is something to show.
  const showFindingsToggle = shownOrder === "smart" && findingsCount > 0;

  const { annotationsFor, headerExtraFor } = useFindingAnnotations({
    findings: ui.findingsVisible ? visibleFindings : [],
    openPaths: openFindingPaths(findings),
    closedIds: ui.closedIds,
    onClose: ui.closeFinding,
    prId: prId ?? "",
    repoFullName: repoFullName ?? null,
    headSha: headSha ?? null,
  });

  const roleByPath = new Map(
    smartDiff ? joinGroups(smartDiff.groups, files).flatMap((g) => g.files.map((f) => [f.path, g.role] as const)) : [],
  );
  const deepLink = useBriefDeepLink({
    files: files.map((f) => ({ path: f.path, role: roleByPath.get(f.path) })),
    headSha: headSha ?? null,
    diffSha: smartDiff?.head_sha ?? null,
    diffLoaded: smart.isSuccess || smart.isError,
    ui,
    order: shownOrder,
  });
  const { currentLine } = deepLink;
  const annotationsWithCurrent = (file: PrFile): FileAnnotations | undefined => {
    const base = annotationsFor(file);
    if (!currentLine || currentLine.path !== file.path) return base;
    return {
      ...base,
      lineCurrent: (ln) => (ln.kind === "add" || ln.kind === "ctx") && ln.newNo === currentLine.line,
    };
  };

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments: true,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        return await create.mutateAsync(input);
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
            {showFindingsToggle && (
              <Button
                kind="ghost"
                size="sm"
                icon={ui.findingsVisible ? "EyeOff" : "Eye"}
                onClick={() => ui.setFindingsVisible(!ui.findingsVisible)}
              >
                {t(ui.findingsVisible ? "hideFindings" : "showFindings", { count: findingsCount })}
              </Button>
            )}
          </div>
        }
      >
        {t(shownOrder === "smart" ? "eyebrow" : "originalEyebrow")} · {t("stats", { files: filesCount, additions, deletions })}
      </SectionLabel>
      {tokens && (
        <div
          data-testid="review-tokens"
          style={{ display: "flex", alignItems: "center", gap: 6, margin: "0 0 10px", fontSize: 12, color: "var(--text-secondary)" }}
        >
          <Icon.Zap size={14} aria-hidden />
          {t("tokensLine", { fresh: tokens.fresh, built: tokens.built })}
        </div>
      )}
      {outOfSync && (
        <div role="status" style={{ margin: "0 0 10px", fontSize: 13, color: "var(--text-secondary)" }}>
          {t(smartDiff.head_sha == null ? "unprovenRevision" : "outOfSync")}
        </div>
      )}
      {deepLink.fromBrief && (
        <div style={{ margin: "0 0 10px" }}>
          <BackToBrief label={tBrief("nav.back")} />
        </div>
      )}
      {deepLink.notice && (
        <div role="status" style={{ margin: "0 0 10px", fontSize: 13, color: "var(--text-secondary)" }}>
          {tBrief(`nav.${deepLink.notice}`, { line: deepLink.noticeLine ?? 0 })}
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
          annotationsFor={annotationsWithCurrent}
          headerExtraFor={headerExtraFor}
        />
      ) : (
        <DiffViewer
          files={files}
          commenting={commenting}
          annotationsFor={annotationsWithCurrent}
          headerExtraFor={headerExtraFor}
          fileOpen={ui.fileOpen}
          onFileOpenChange={(path, open) => ui.setFilesOpen([path], open)}
        />
      )}
    </section>
  );
}
