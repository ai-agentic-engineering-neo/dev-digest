"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFindingApi } from "@/components/diff-viewer";
import {
  usePrComments,
  useCreatePrComment,
  usePrReviews,
  useFindingAction,
  useReviewResultsSync,
} from "@/lib/hooks/reviews";
import { useSmartDiff } from "@/lib/hooks/smart-diff";
import { notify } from "@/lib/toast";
import type { PrDetail } from "@devdigest/shared";
import { FindingCard } from "../FindingCard";
import { SmartDiffGroup } from "./_components/SmartDiffGroup";
import { DEFAULT_DIFF_ORDER, ROLE_LABEL_KEY, type DiffOrder } from "./constants";
import { buildRenderGroups } from "./helpers";
import { useStickyTop } from "./use-sticky-top";

interface DiffTabProps {
  prId: string | null;
  pr: PrDetail;
  repoFullName: string | null;
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
}

export function DiffTab({ prId, pr, repoFullName, canComment }: DiffTabProps) {
  const t = useTranslations("prReview");
  const { files, files_count: filesCount, head_sha: headSha } = pr;
  const { data: comments } = usePrComments(prId);
  const { data: reviews } = usePrReviews(prId);
  const smart = useSmartDiff(prId);
  const create = useCreatePrComment(prId);
  const action = useFindingAction();
  const stickyTop = useStickyTop();
  useReviewResultsSync(prId);
  // Comments start hidden so the diff is clean by default — toggle to reveal.
  const [showComments, setShowComments] = React.useState(false);
  const [order, setOrder] = React.useState<DiffOrder>(DEFAULT_DIFF_ORDER);

  const allFindings = React.useMemo(() => reviews?.flatMap((r) => r.findings) ?? [], [reviews]);
  const hasReviews = (reviews?.length ?? 0) > 0;
  const groups = React.useMemo(
    () => (smart.data ? buildRenderGroups(smart.data, files, allFindings) : null),
    [smart.data, files, allFindings],
  );
  const toggleCount = (comments?.length ?? 0) + allFindings.length;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setShowComments(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : t("diffTab.postFailed"));
        throw err;
      }
    },
  };

  const findingsApi: DiffFindingApi = {
    findings: allFindings,
    show: showComments,
    renderFinding: (f) => (
      <FindingCard
        f={f}
        defaultExpanded
        pending={action.isPending}
        repoFullName={repoFullName}
        headSha={headSha}
        onAction={(act) => action.mutate({ findingId: f.id, action: act, prId: prId ?? undefined })}
      />
    ),
  };

  const flat = <DiffViewer files={files} commenting={commenting} findings={findingsApi} />;

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1" role="group" aria-label={t("smartDiff.orderToggle")}>
              <Button kind="ghost" size="sm" active={order === "smart"} onClick={() => setOrder("smart")}>
                {t("smartDiff.smartOrder")}
              </Button>
              <Button kind="ghost" size="sm" active={order === "original"} onClick={() => setOrder("original")}>
                {t("smartDiff.originalOrder")}
              </Button>
            </div>
            {toggleCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showComments ? "EyeOff" : "Eye"}
                onClick={() => setShowComments((v) => !v)}
              >
                {t(showComments ? "diffTab.hideComments" : "diffTab.showComments", { count: toggleCount })}
              </Button>
            )}
          </div>
        }
      >
        {t("diffTab.title", { count: filesCount })}
      </SectionLabel>
      {order === "original" || !groups ? (
        <>
          {order === "smart" && smart.isError && (
            <p className="mb-2 text-xs text-text-muted">{t("smartDiff.unavailable")}</p>
          )}
          {flat}
        </>
      ) : (
        <>
          <p className="mb-2 text-xs text-text-muted">{t("smartDiff.groupedByRole")}</p>
          {reviews && !hasReviews && (
            <p className="mb-2 text-xs text-text-secondary">{t("smartDiff.noReviewsYet")}</p>
          )}
          <div className="flex flex-col gap-3">
            {groups.map((g) => (
              <SmartDiffGroup
                key={g.role}
                label={t(`smartDiff.${ROLE_LABEL_KEY[g.role]}`)}
                group={g}
                showCounter={hasReviews}
                stickyTop={stickyTop}
                commenting={commenting}
                findings={findingsApi}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
