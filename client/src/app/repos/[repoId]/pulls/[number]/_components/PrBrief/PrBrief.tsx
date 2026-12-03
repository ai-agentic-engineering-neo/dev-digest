"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import { BlastRadiusCard } from "./_components/BlastRadiusCard";
import { IntentCard } from "./_components/IntentCard";

/** PR Brief section of the Overview tab. Second column: Blast Radius (M4). */
interface PrBriefProps {
  prId: string;
  repoId: string;
  repoFullName: string | null;
  baseRef: string;
}

export function PrBrief({ prId, repoId, repoFullName, baseRef }: PrBriefProps) {
  const t = useTranslations("brief");
  return (
    <section>
      <SectionLabel icon="Layers">{t("prBrief")}</SectionLabel>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <IntentCard prId={prId} />
        <BlastRadiusCard prId={prId} repoId={repoId} repoFullName={repoFullName} baseRef={baseRef} />
      </div>
    </section>
  );
}
