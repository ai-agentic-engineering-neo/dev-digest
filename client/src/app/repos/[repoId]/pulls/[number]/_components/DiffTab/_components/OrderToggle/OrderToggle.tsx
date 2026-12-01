/* OrderToggle — Smart order / Original order (R6). @devdigest/ui has no segmented
   control, so this is two Buttons with `active` and `aria-pressed`. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { DiffOrder } from "../../constants";

const GROUP_STYLE: React.CSSProperties = { display: "inline-flex", gap: 4 };

export function OrderToggle({ value, onChange }: { value: DiffOrder; onChange: (order: DiffOrder) => void }) {
  const t = useTranslations("prReview");
  return (
    <div role="group" aria-label={t("smartDiff.orderLabel")} style={GROUP_STYLE}>
      <Button
        kind="tertiary"
        size="sm"
        active={value === "smart"}
        aria-pressed={value === "smart"}
        onClick={() => onChange("smart")}
      >
        {t("smartDiff.smartOrder")}
      </Button>
      <Button
        kind="tertiary"
        size="sm"
        active={value === "original"}
        aria-pressed={value === "original"}
        onClick={() => onChange("original")}
      >
        {t("smartDiff.originalOrder")}
      </Button>
    </div>
  );
}
