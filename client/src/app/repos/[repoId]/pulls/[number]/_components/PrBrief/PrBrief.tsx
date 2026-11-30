"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel } from "@devdigest/ui";
import { IntentCard } from "./_components/IntentCard";

/** PR Brief section of the Overview tab. The second column is reserved for Blast Radius (M4). */
export function PrBrief({ prId }: { prId: string }) {
  const t = useTranslations("brief");
  return (
    <section>
      <SectionLabel icon="Layers">{t("prBrief")}</SectionLabel>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <IntentCard prId={prId} />
      </div>
    </section>
  );
}
