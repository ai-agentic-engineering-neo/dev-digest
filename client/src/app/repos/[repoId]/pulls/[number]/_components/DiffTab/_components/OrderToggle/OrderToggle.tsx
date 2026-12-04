"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { s } from "./styles";

export type DiffOrder = "smart" | "original";

/** `value` is the order actually rendered; `smartDisabled` when Smart order can't be shown (e.g. out of sync). */
export function OrderToggle({
  value,
  onChange,
  smartDisabled = false,
}: {
  value: DiffOrder;
  onChange: (order: DiffOrder) => void;
  smartDisabled?: boolean;
}) {
  const t = useTranslations("prReview.smartDiff");
  const options: { id: DiffOrder; label: string; disabled: boolean }[] = [
    { id: "smart", label: t("smartOrder"), disabled: smartDisabled },
    { id: "original", label: t("originalOrder"), disabled: false },
  ];
  return (
    <div role="group" aria-label={t("orderLabel")} style={s.wrap}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          disabled={o.disabled}
          onClick={() => onChange(o.id)}
          style={s.option(value === o.id, o.disabled)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
