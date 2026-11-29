/* DiffOrderToggle — "Smart order / Original order" switch of the Files changed
   tab. Local state of DiffTab; clicking sends no request. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { DIFF_ORDERS, type DiffOrder } from "./constants";
import { s } from "./styles";

export interface DiffOrderToggleProps {
  order: DiffOrder;
  onChange: (next: DiffOrder) => void;
  /** Smart order is unavailable (the roles failed to load). */
  disabled?: boolean;
}

export function DiffOrderToggle({ order, onChange, disabled = false }: DiffOrderToggleProps) {
  const t = useTranslations("prReview");
  return (
    <div role="group" aria-label={t("smartDiff.order.label")} style={s.row}>
      {DIFF_ORDERS.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={order === value}
          disabled={disabled}
          onClick={() => onChange(value)}
          style={s.pill(order === value, disabled)}
        >
          {t(`smartDiff.order.${value}`)}
        </button>
      ))}
    </div>
  );
}

export default DiffOrderToggle;
