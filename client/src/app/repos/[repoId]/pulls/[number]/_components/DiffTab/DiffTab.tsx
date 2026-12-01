"use client";

import React from "react";
import { SectionLabel, Button, Skeleton } from "@devdigest/ui";
import { useTranslations } from "next-intl";
import {
  DiffViewer,
  opensByDefault,
  type DiffCommentApi,
  type DiffFindingsApi,
  type DiffOpenApi,
} from "@/components/diff-viewer";
import {
  usePrComments,
  useCreatePrComment,
  usePrReviews,
  useSmartDiff,
  useFindingAction,
} from "@/lib/hooks/reviews";
import { notify } from "@/lib/toast";
import type { PrFile, SmartDiffRole } from "@devdigest/shared";
import { FindingCard } from "../FindingCard";
import { SmartGroup } from "./_components/SmartGroup";
import { COLLAPSED_ROLES, ROLE_META } from "./constants";
import { countFilesWithFindings, groupFiles, latestFindings, latestReviews } from "./helpers";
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
  // A new set of PR files (new commits) needs a new grouping.
  const smartDiff = useSmartDiff(prId, files.map((f) => f.path).join("\n"));
  const action = useFindingAction();
  const [order, setOrder] = React.useState<"smart" | "original">("smart");
  // Kept here so that opened and collapsed groups survive an order switch.
  const [openRoles, setOpenRoles] = React.useState<Partial<Record<SmartDiffRole, boolean>>>({});
  // Likewise for file cards, by path. A file that is not listed is in its default state.
  const [openFiles, setOpenFiles] = React.useState<ReadonlyMap<string, boolean>>(() => new Map());
  // Findings on files outside the PR are drawn nowhere, so they do not count.
  const paths = new Set(files.map((f) => f.path));
  const items = latestFindings(reviews ?? []).filter((f) => paths.has(f.file));
  const noReview = !!reviews && latestReviews(reviews).length === 0;

  // Until toggled: finding cards are shown and GitHub comments are hidden.
  const [visibility, setVisibility] = React.useState<boolean | null>(null);
  const showCards = visibility ?? true;
  const showComments = visibility ?? false;
  const commentCount = comments?.length ?? 0;
  const toggleCount = commentCount + items.length;
  const somethingHidden = visibility === null ? commentCount > 0 : !visibility;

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
    showCards,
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

  const isFileOpen = (file: PrFile) => openFiles.get(file.path) ?? opensByDefault(file);
  const setFilesOpen = (changed: PrFile[], open: boolean) =>
    setOpenFiles((current) => {
      const next = new Map(current);
      for (const file of changed) next.set(file.path, open);
      return next;
    });
  const openState: DiffOpenApi = {
    isOpen: isFileOpen,
    onToggle: (file) => setFilesOpen([file], !isFileOpen(file)),
  };

  const isSmart = order === "smart";
  const groups = isSmart && smartDiff.data ? groupFiles(files, smartDiff.data) : null;
  const isGrouping = isSmart && !smartDiff.data && smartDiff.isPending;
  const groupingFailed = isSmart && !smartDiff.data && !smartDiff.isPending;

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          toggleCount > 0 ? (
            <Button
              kind="ghost"
              size="sm"
              icon={somethingHidden ? "Eye" : "EyeOff"}
              onClick={() => setVisibility(somethingHidden)}
            >
              {t(somethingHidden ? "smartDiff.showComments" : "smartDiff.hideComments", {
                count: toggleCount,
              })}
            </Button>
          ) : undefined
        }
      >
        {t("smartDiff.filesChanged", { count: filesCount })}
      </SectionLabel>
      <div style={s.toolbarRow}>
        <div style={s.toolbar}>
          {(["smart", "original"] as const).map((value) => (
            <Button
              key={value}
              kind="tertiary"
              size="sm"
              active={order === value}
              aria-pressed={order === value}
              onClick={() => setOrder(value)}
            >
              {t(`smartDiff.${value}Order`)}
            </Button>
          ))}
        </div>
      </div>
      {noReview && <div style={s.note}>{t("smartDiff.noReview")}</div>}
      {groupingFailed && (
        <div style={s.errorRow}>
          <span>{t("smartDiff.groupError")}</span>
          <Button kind="secondary" size="sm" onClick={() => smartDiff.refetch()}>
            {t("smartDiff.retry")}
          </Button>
        </div>
      )}
      {isGrouping && (
        <div style={s.groups}>
          {Object.keys(ROLE_META).map((role) => (
            <Skeleton key={role} height={36} />
          ))}
        </div>
      )}
      {groups && (
        <div style={s.groups}>
          {groups.map((g) => {
            const meta = ROLE_META[g.role];
            const open = openRoles[g.role] ?? !COLLAPSED_ROLES.includes(g.role);
            const setOpen = (value: boolean) =>
              setOpenRoles((roles) => ({ ...roles, [g.role]: value }));
            const anyFileOpen = g.files.some(isFileOpen);
            return (
              <SmartGroup
                key={g.role}
                label={t(`smartDiff.${meta.labelKey}`)}
                hint={t(`smartDiff.${meta.hintKey}`)}
                color={meta.color}
                filesCount={g.files.length}
                findingFiles={countFilesWithFindings(g.files, items)}
                open={open}
                onToggle={() => setOpen(!open)}
                allFiles={{
                  anyOpen: anyFileOpen,
                  // Also opens a closed group, so that the result is on screen.
                  onToggle: () => {
                    setFilesOpen(g.files, !anyFileOpen);
                    setOpen(true);
                  },
                }}
              >
                <DiffViewer
                  files={g.files}
                  commenting={commenting}
                  findings={findings}
                  openState={openState}
                />
              </SmartGroup>
            );
          })}
        </div>
      )}
      {!isGrouping && !groups && (
        <DiffViewer
          files={files}
          commenting={commenting}
          findings={findings}
          openState={openState}
        />
      )}
    </section>
  );
}
