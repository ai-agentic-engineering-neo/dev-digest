"use client";

import React from "react";
import { SectionLabel, Button } from "@devdigest/ui";
import { useTranslations } from "next-intl";
import { DiffViewer, type DiffCommentApi, type DiffFindingsApi } from "@/components/diff-viewer";
import {
  usePrComments,
  useCreatePrComment,
  usePrReviews,
  useSmartDiff,
  useFindingAction,
} from "@/lib/hooks/reviews";
import { notify } from "@/lib/toast";
import type { PrFile } from "@devdigest/shared";
import { FindingCard } from "../FindingCard";
import { SmartGroup } from "./_components/SmartGroup";
import { COLLAPSED_ROLES, ROLE_LABEL_KEYS } from "./constants";
import { countFilesWithFindings, groupFiles, latestFindings } from "./helpers";
import { s } from "./styles";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
}

export function DiffTab({ prId, filesCount, files, canComment }: DiffTabProps) {
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const t = useTranslations("prReview");
  const { data: reviews } = usePrReviews(prId);
  const { data: smartDiff } = useSmartDiff(prId);
  const action = useFindingAction();
  const [order, setOrder] = React.useState<"smart" | "original">("smart");
  const items = latestFindings(reviews ?? []);
  // Until toggled: shown when there are findings, otherwise the diff stays clean.
  const [visibility, setVisibility] = React.useState<boolean | null>(null);
  const showComments = visibility ?? items.length > 0;

  const toggleCount = (comments?.length ?? 0) + items.length;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setVisibility(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : "Couldn't post the comment to GitHub.");
        throw err;
      }
    },
  };

  const findings: DiffFindingsApi = {
    items,
    showCards: showComments,
    renderCard: (f) => (
      <FindingCard
        f={f}
        defaultExpanded
        pending={action.isPending && action.variables?.findingId === f.id}
        onAction={(kind) =>
          prId && action.mutate({ findingId: f.id, action: kind, prId })
        }
      />
    ),
  };

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          toggleCount > 0 ? (
            <Button
              kind="ghost"
              size="sm"
              icon={showComments ? "EyeOff" : "Eye"}
              onClick={() => setVisibility(!showComments)}
            >
              {t(showComments ? "smartDiff.hideComments" : "smartDiff.showComments", {
                count: toggleCount,
              })}
            </Button>
          ) : undefined
        }
      >
        {t("smartDiff.filesChanged", { count: filesCount })}
      </SectionLabel>
      <div style={s.toolbar}>
        {(["smart", "original"] as const).map((value) => (
          <Button
            key={value}
            kind="tertiary"
            size="sm"
            active={order === value}
            style={order === value ? s.segmentActive : undefined}
            aria-pressed={order === value}
            onClick={() => setOrder(value)}
          >
            {t(`smartDiff.${value}Order`)}
          </Button>
        ))}
      </div>
      {reviews?.length === 0 && <div style={s.note}>{t("smartDiff.noReview")}</div>}
      {order === "smart" && smartDiff ? (
        <div style={s.groups}>
          {groupFiles(files, smartDiff).map((g) => (
            <SmartGroup
              key={g.role}
              label={t(`smartDiff.${ROLE_LABEL_KEYS[g.role]}`)}
              filesCount={g.files.length}
              findingFiles={countFilesWithFindings(g.files, items)}
              defaultOpen={!COLLAPSED_ROLES.includes(g.role)}
            >
              <DiffViewer files={g.files} commenting={commenting} findings={findings} />
            </SmartGroup>
          ))}
        </div>
      ) : (
        <DiffViewer files={files} commenting={commenting} findings={findings} />
      )}
    </section>
  );
}
