"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Markdown, SectionLabel } from "@devdigest/ui";
import { BlastRadiusCard } from "./_components/BlastRadiusCard";
import { IntentCard } from "./_components/IntentCard";
import { PrBriefCard } from "./_components/PrBriefCard";
import { RiskAreas } from "./_components/RiskAreas";
import { ReviewFocus } from "./_components/ReviewFocus";
import { usePrBrief } from "@/lib/hooks/brief";
import { briefDiffHref, descriptionToMarkdown } from "./helpers";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string;
  prBody: string | null | undefined;
  repoId: string;
  number: number;
  /** "owner/repo" (null until the repo is loaded) — for GitHub deep-links. */
  repoFullName: string | null;
  /** PR head SHA (null until the PR is loaded) — for the brief's freshness/review lookup. */
  prHeadSha?: string | null;
}

export function OverviewTab({ prId, prBody, repoId, number, repoFullName, prHeadSha = null }: OverviewTabProps) {
  const router = useRouter();
  const brief = usePrBrief(prId).data?.brief ?? null;
  const repoName = repoFullName ?? "";
  // briefDiffHref is query-only (`?tab=diff&…`): anchor it to this PR's route.
  const onNavigateHref = (href: string) => router.push(`/repos/${repoId}/pulls/${number}${href}`);
  return (
    <>
      <PrBriefCard
        prId={prId}
        prHeadSha={prHeadSha}
        repoFullName={repoName}
        onNavigateRef={(ref) => onNavigateHref(briefDiffHref(ref))}
      />
      <div style={s.topRow}>
        <div style={{ display: "flex", flexDirection: "column", gap: 24, minWidth: 0 }}>
          <IntentCard prId={prId} hideRiskChips={(brief?.risks.length ?? 0) > 0} />
          {brief && <RiskAreas risks={brief.risks} repoFullName={repoName} onNavigateRef={onNavigateHref} />}
        </div>
        <BlastRadiusCard repoId={repoId} number={number} repoFullName={repoFullName} />
      </div>
      {brief && <ReviewFocus items={brief.review_focus} repoFullName={repoName} onNavigateRef={onNavigateHref} />}
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">Description</SectionLabel>
          <div style={s.descriptionBox}>
            <Markdown>{descriptionToMarkdown(prBody)}</Markdown>
          </div>
        </section>
      )}
    </>
  );
}
