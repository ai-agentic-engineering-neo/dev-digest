"use client";

import React from "react";
import { SectionLabel } from "@devdigest/ui";
import type { IntentState } from "@/lib/hooks/intent";
import { IntentCard } from "./_components/IntentCard";
import { s } from "./styles";

interface OverviewTabProps {
  prId: string | null;
  prBody: string | null | undefined;
  /** Held by the page, so the first computation does not depend on this tab. */
  intent: IntentState;
}

export function OverviewTab({ prId, prBody, intent }: OverviewTabProps) {
  return (
    <>
      <IntentCard prId={prId} state={intent} />
      {prBody && (
        <section>
          <SectionLabel icon="MessageSquare">Description</SectionLabel>
          <div style={s.descriptionBox}>{prBody}</div>
        </section>
      )}
    </>
  );
}
