"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import { useToast } from "@/lib/toast";
import { usePrBrief } from "@/lib/hooks/brief";
import { IntentCard } from "../IntentCard";
import { BlastRadiusCard } from "./_components/BlastRadiusCard";
import { PrBriefCard } from "./_components/PrBriefCard";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  prBody: string | null | undefined;
  repoId: string;
  repoFullName: string | null;
  headSha: string;
  onOpenFile: (file: string, line: number | null) => void;
  /** Paths of the files in this PR's diff. */
  diffFiles: string[];
}

export function OverviewTab({ prId, prBody, repoId, repoFullName, headSha, onOpenFile, diffFiles }: OverviewTabProps) {
  const t = useTranslations("prReview");
  const tBrief = useTranslations("brief");
  const { toast } = useToast();
  const openBriefFile = (file: string, line: number | null) => {
    if (!diffFiles.includes(file)) {
      toast(tBrief("card.fileNotInDiff"));
      return;
    }
    onOpenFile(file, line);
  };
  const briefShown = !!usePrBrief(prId).data?.brief;
  return (
    <>
      {prId && <PrBriefCard prId={prId} onOpenFile={openBriefFile} />}
      {prId && (
        <div style={s.cards}>
          <IntentCard prId={prId} hideRiskAreas={briefShown} />
          <BlastRadiusCard prId={prId} repoId={repoId} repoFullName={repoFullName} headSha={headSha} />
        </div>
      )}
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">{t("overview.description")}</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
