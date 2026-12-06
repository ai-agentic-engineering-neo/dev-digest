"use client";

import React from "react";
import { SectionLabel } from "@devdigest/ui";
import { usePrIntent } from "../../../../../../../lib/hooks/reviews";
import { IntentCard, IntentEmptyState, type IntentCardData } from "../IntentCard";
import { s } from "./styles";

interface OverviewTabProps {
  prBody: string | null | undefined;
  prId: string;
}

export function OverviewTab({ prBody, prId }: OverviewTabProps) {
  const { data: intent, isLoading } = usePrIntent(prId);

  return (
    <>
      {prId && isLoading && (
        <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "8px 0" }}>
          Checking for intent…
        </div>
      )}
      {prId && !isLoading && intent && (
        <IntentCard intent={intent as unknown as IntentCardData} prId={prId} />
      )}
      {prId && !isLoading && !intent && <IntentEmptyState prId={prId} />}

      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">Description</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
