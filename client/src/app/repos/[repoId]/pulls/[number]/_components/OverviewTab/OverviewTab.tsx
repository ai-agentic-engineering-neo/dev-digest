"use client";

import React from "react";
import { SectionLabel } from "@devdigest/ui";
import type { IntentState } from "@/lib/hooks/intent";
import { BlastRadiusCard } from "./_components/BlastRadiusCard";
import { IntentCard } from "./_components/IntentCard";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  /** The PR's repository: the Re-index button of the blast card needs it. */
  repoId: string | null;
  prBody: string | null | undefined;
  /** Held by the page, so the first computation does not depend on this tab. */
  intent: IntentState;
  /** The PR data's `dataUpdatedAt`: the blast radius is read once the PR is stored. */
  prUpdatedAt: number;
  repoFullName: string | null;
  headSha: string;
}

export function OverviewTab({ prId, repoId, prBody, intent, prUpdatedAt, repoFullName, headSha }: OverviewTabProps) {
  return (
    <>
      <div style={s.cards}>
        <IntentCard prId={prId} state={intent} />
        <BlastRadiusCard
          prId={prId}
          repoId={repoId}
          prUpdatedAt={prUpdatedAt}
          repoFullName={repoFullName}
          headSha={headSha}
        />
      </div>
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">Description</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
