"use client";

import React from "react";
import { SectionLabel } from "@devdigest/ui";
import type { IntentState } from "@/lib/hooks/intent";
import { BlastRadiusCard } from "./_components/BlastRadiusCard";
import { IntentCard } from "./_components/IntentCard";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  prBody: string | null | undefined;
  /** Held by the page, so the first computation does not depend on this tab. */
  intent: IntentState;
  /** The PR data's `dataUpdatedAt`: the blast radius is read once the PR is stored. */
  prUpdatedAt: number;
  repoFullName: string | null;
  headSha: string;
}

export function OverviewTab({ prId, prBody, intent, prUpdatedAt, repoFullName, headSha }: OverviewTabProps) {
  return (
    <>
      <IntentCard prId={prId} state={intent} />
      <BlastRadiusCard
        prId={prId}
        prUpdatedAt={prUpdatedAt}
        repoFullName={repoFullName}
        headSha={headSha}
      />
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">Description</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
