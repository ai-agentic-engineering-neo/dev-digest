/* DiffFindingCard — the finding card the diff viewer renders under a line. A
   stable component: it reads the PR (id, repo, head) from DiffFindingProvider
   and runs Accept/Dismiss through useFindingAction itself. */
"use client";

import React from "react";
import type { FindingRecord } from "@devdigest/shared";
import { useFindingAction } from "@/lib/hooks/reviews";
import { FindingCard } from "@/components/finding-card";
import { DiffFindingContext, type DiffFindingContextValue } from "./context";

export function DiffFindingProvider({
  prId,
  repoFullName,
  headSha,
  children,
}: DiffFindingContextValue & { children: React.ReactNode }) {
  const value = React.useMemo(() => ({ prId, repoFullName, headSha }), [prId, repoFullName, headSha]);
  return <DiffFindingContext.Provider value={value}>{children}</DiffFindingContext.Provider>;
}

export function DiffFindingCard({ finding }: { finding: FindingRecord }) {
  const { prId, repoFullName, headSha } = React.useContext(DiffFindingContext);
  const action = useFindingAction();
  return (
    <FindingCard
      f={finding}
      defaultExpanded
      pending={action.isPending}
      repoFullName={repoFullName}
      headSha={headSha}
      onAction={(kind) => {
        if (prId) action.mutate({ findingId: finding.id, action: kind, prId });
      }}
    />
  );
}
