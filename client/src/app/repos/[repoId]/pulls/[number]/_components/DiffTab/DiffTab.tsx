"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button, Skeleton } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFindingsApi } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment, usePrReviews, useFindingAction } from "@/lib/hooks/reviews";
import { useSmartDiff } from "@/lib/hooks/smart-diff";
import type { PrFile, SmartDiffRole } from "@devdigest/shared";
import { latestFindingsPerAgent } from "../../../helpers";
import { FindingCard } from "../FindingCard";
import { SmartDiffGroup } from "../SmartDiffGroup";
import { DiffOrderToggle } from "../DiffOrderToggle";
import { SEVERITY_WORD_KEY } from "./constants";
import {
  bucketByRole,
  defaultShown,
  filesWithFindingsCount,
  findingsInFiles,
  firstSeverityIn,
  hasAnyReview,
  isGroupOpenByDefault,
  visibilityToggle,
} from "./helpers";
import { s } from "./styles";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  repoFullName?: string | null;
  headSha?: string | null;
}

export function DiffTab({ prId, filesCount, files, canComment, repoFullName, headSha }: DiffTabProps) {
  const t = useTranslations("prReview");
  const {
    data: comments,
    isLoading: commentsLoading,
    isError: commentsError,
    refetch: refetchComments,
  } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const { data: reviews } = usePrReviews(prId);
  const noReviewYet = !!reviews && !hasAnyReview(reviews);
  // `isLoading`, not `isPending`: with no prId the query is disabled and the
  // tab must show the flat list rather than wait on the placeholder.
  const { data: smartDiff, isLoading: smartLoading, isError: smartError } = useSmartDiff(prId, headSha);
  const action = useFindingAction();

  const [order, setOrder] = React.useState<"smart" | "original">("smart");
  // null = the user has not chosen: findings (and comments with them) show when the PR has findings.
  const [userShown, setUserShown] = React.useState<boolean | null>(null);
  const [groupOpen, setGroupOpen] = React.useState<Partial<Record<SmartDiffRole, boolean>>>({});

  const findings = findingsInFiles(
    latestFindingsPerAgent(reviews ?? []).map((p) => p.finding),
    files,
  );
  const shown = defaultShown(userShown, findings.length);
  const commentCount = comments?.length ?? 0;
  const toggle = visibilityToggle(commentCount, findings.length, shown);

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments: shown,
    posting: create.isPending,
    // A failure is toasted by the global error policy; the rejection reaches
    // the composer, which keeps the draft open.
    onSubmit: async (input) => {
      const res = await create.mutateAsync(input);
      setUserShown(true); // a just-posted comment shouldn't stay hidden
      return res;
    },
  };

  const findingsApi: DiffFindingsApi = {
    findings,
    show: shown,
    renderCard: (f) => (
      <FindingCard
        f={f}
        defaultExpanded
        pending={action.isPending}
        repoFullName={repoFullName}
        headSha={headSha}
        onAction={(kind) => {
          if (prId) action.mutate({ findingId: f.id, action: kind, prId });
        }}
      />
    ),
    labels: {
      severity: {
        CRITICAL: t(`smartDiff.severity.${SEVERITY_WORD_KEY.CRITICAL}`),
        WARNING: t(`smartDiff.severity.${SEVERITY_WORD_KEY.WARNING}`),
        SUGGESTION: t(`smartDiff.severity.${SEVERITY_WORD_KEY.SUGGESTION}`),
      },
      fileDot: t("smartDiff.fileDot"),
      unplacedTitle: (count) => t("smartDiff.unplacedTitle", { count }),
    },
  };

  const flat = order === "original" || smartError || !smartDiff;

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <span style={s.headerRight}>
            {commentsLoading ? (
              <span style={s.muted}>{t("diffTab.commentsLoading")}</span>
            ) : commentsError && !comments ? (
              <span style={s.errorRow}>
                <span style={s.muted}>{t("diffTab.commentsError")}</span>
                <Button kind="ghost" size="sm" icon="RefreshCw" onClick={() => refetchComments()}>
                  {t("diffTab.commentsRetry")}
                </Button>
              </span>
            ) : toggle ? (
              <Button
                kind="ghost"
                size="sm"
                icon={shown ? "EyeOff" : "Eye"}
                onClick={() => setUserShown(!shown)}
              >
                {t(`smartDiff.${toggle.key}`, toggle.values)}
              </Button>
            ) : undefined}
            <DiffOrderToggle order={order} onChange={setOrder} disabled={smartError} />
          </span>
        }
      >
        {t("smartDiff.filesChangedTitle", { count: filesCount })}
      </SectionLabel>
      {noReviewYet && <p style={s.hint}>{t("smartDiff.noReviewYet")}</p>}
      {smartLoading && order === "smart" ? (
        <div style={s.placeholder} aria-label={t("smartDiff.loading")}>
          <Skeleton height={40} />
          <Skeleton height={40} />
        </div>
      ) : flat ? (
        <DiffViewer files={files} commenting={commenting} findings={findingsApi} />
      ) : (
        <div style={s.groups} role="region" aria-label={t("smartDiff.groupedByRole")}>
          {bucketByRole(files, smartDiff).map((g) => {
            const findingFiles = filesWithFindingsCount(g.files, findings);
            return (
              <SmartDiffGroup
                key={g.role}
                role={g.role}
                files={g.files}
                findingFiles={findingFiles}
                topSeverity={firstSeverityIn(g.files, findings)}
                open={groupOpen[g.role] ?? isGroupOpenByDefault(g.role, findingFiles > 0)}
                onToggle={(open) => setGroupOpen((prev) => ({ ...prev, [g.role]: open }))}
                viewer={{ commenting, findings: findingsApi }}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}
