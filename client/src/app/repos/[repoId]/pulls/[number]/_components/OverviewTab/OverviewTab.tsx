"use client";

import React from "react";
import { SectionLabel } from "@devdigest/ui";
import { PrBrief } from "../PrBrief";

interface OverviewTabProps {
  prBody: string | null | undefined;
  prId: string | null;
}

export function OverviewTab({ prBody, prId }: OverviewTabProps) {
  return (
    <>
      {prId && <PrBrief prId={prId} />}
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
