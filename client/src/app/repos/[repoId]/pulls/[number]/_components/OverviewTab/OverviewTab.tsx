"use client";

import React from "react";
import { SectionLabel } from "@devdigest/ui";
import { PrBrief } from "../PrBrief";

interface OverviewTabProps {
  prBody: string | null | undefined;
  prId: string | null;
  repoId: string;
  repoFullName: string | null;
  baseRef: string;
}

export function OverviewTab({ prBody, prId, repoId, repoFullName, baseRef }: OverviewTabProps) {
  return (
    <>
      {prId && <PrBrief prId={prId} repoId={repoId} repoFullName={repoFullName} baseRef={baseRef} />}
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">Description</SectionLabel>
          <div className="border border-border rounded-lg bg-bg-elevated p-[18px] text-sm text-text-secondary whitespace-pre-wrap leading-[1.55]">
            {prBody}
          </div>
        </section>
      )}
    </>
  );
}
