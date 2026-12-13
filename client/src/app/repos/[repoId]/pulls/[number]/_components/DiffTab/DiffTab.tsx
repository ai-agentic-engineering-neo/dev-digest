"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button, Skeleton } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFindingsApi, type DiffFocus } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment, usePrReviews } from "@/lib/hooks/reviews";
import { useSmartDiff } from "@/lib/hooks/smart-diff";
import type { FindingRecord, PrFile, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import { latestFindingsPerAgent } from "../../../helpers";
import { DiffFindingCard, DiffFindingProvider } from "../DiffFindingCard";
import { SmartDiffGroup } from "../SmartDiffGroup";
import { DiffOrderToggle, type DiffOrder } from "../DiffOrderToggle";
import { SEVERITY_WORD_KEY } from "./constants";
import {
  bucketByRole,
  defaultShown,
  diffBodyMode,
  filesWithFindingsCount,
  findingsInFiles,
  firstSeverityIn,
  groupHoldsFocus,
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
  /** Deep link (`?file=&line=`): that file opens and scrolls into view. */
  focus?: DiffFocus | null;
}

export function DiffTab({ prId, filesCount, files, canComment, repoFullName, headSha, focus }: DiffTabProps) {
  const t = useTranslations("prReview");
  const {
    data: comments,
    isLoading: commentsLoading,
    isError: commentsError,
    refetch: refetchComments,
  } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const { data: reviews, isError: reviewsError, refetch: refetchReviews } = usePrReviews(prId);
  const noReviewYet = !!reviews && !hasAnyReview(reviews);
  // `isLoading`, not `isPending`: with no prId the query is disabled and the
  // tab must show the flat list rather than wait on the placeholder.
  const { data: smartDiff, isLoading: smartLoading, isError: smartError } = useSmartDiff(
    prId,
    headSha,
    React.useMemo(() => files.map((f) => f.path), [files]),
  );

  const [order, setOrder] = React.useState<DiffOrder>("smart");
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
    Card: DiffFindingCard,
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

  const mode = diffBodyMode(order, { loading: smartLoading, error: smartError, hasRoles: !!smartDiff });

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <span style={s.headerRight}>
            {reviewsError && !reviews && (
              <span style={s.errorRow}>
                <span style={s.muted}>{t("smartDiff.findingsError")}</span>
                <Button kind="ghost" size="sm" icon="RefreshCw" onClick={() => refetchReviews()}>
                  {t("smartDiff.findingsRetry")}
                </Button>
              </span>
            )}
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
      <DiffFindingProvider prId={prId} repoFullName={repoFullName} headSha={headSha}>
        <DiffBody
          mode={mode}
          files={files}
          smartDiff={smartDiff}
          findings={findings}
          commenting={commenting}
          findingsApi={findingsApi}
          focus={focus}
          groupOpen={groupOpen}
          onToggleGroup={(role, open) => setGroupOpen((prev) => ({ ...prev, [role]: open }))}
        />
      </DiffFindingProvider>
    </section>
  );
}

interface DiffBodyProps {
  mode: ReturnType<typeof diffBodyMode>;
  files: PrFile[];
  smartDiff: SmartDiff | undefined;
  findings: FindingRecord[];
  commenting: DiffCommentApi;
  findingsApi: DiffFindingsApi;
  focus?: DiffFocus | null;
  groupOpen: Partial<Record<SmartDiffRole, boolean>>;
  onToggleGroup: (role: SmartDiffRole, open: boolean) => void;
}

function DiffBody({ mode, files, smartDiff, findings, commenting, findingsApi, focus, groupOpen, onToggleGroup }: DiffBodyProps) {
  const t = useTranslations("prReview");
  if (mode === "placeholder") {
    return (
      <div style={s.placeholder} role="status" aria-label={t("smartDiff.loading")}>
        <Skeleton height={40} />
        <Skeleton height={40} />
      </div>
    );
  }
  // "grouped" implies the roles are there; the check narrows the type.
  if (mode === "flat" || !smartDiff) {
    return <DiffViewer files={files} commenting={commenting} findings={findingsApi} focus={focus} />;
  }
  return (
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
            open={groupOpen[g.role] ?? (groupHoldsFocus(g.files, focus) || isGroupOpenByDefault(g.role, findingFiles > 0))}
            onToggle={(open) => onToggleGroup(g.role, open)}
            viewer={{ commenting, findings: findingsApi, focus }}
          />
        );
      })}
    </div>
  );
}
