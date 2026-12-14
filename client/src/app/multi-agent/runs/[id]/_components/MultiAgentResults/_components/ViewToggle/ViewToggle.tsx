"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { VIEW_MODES, type ViewMode } from "../../constants";
import { s } from "../../styles";

/** Columns / Tabs switch: a radio group of two buttons, operable by keyboard. */
export function ViewToggle({ value, onChange }: { value: ViewMode; onChange: (mode: ViewMode) => void }) {
  const t = useTranslations("runs");
  return (
    <div role="radiogroup" aria-label={t("results.viewMode")} style={s.toggle}>
      {VIEW_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={value === mode}
          style={s.toggleBtn(value === mode)}
          onClick={() => onChange(mode)}
        >
          {t(mode === "columns" ? "results.viewColumns" : "results.viewTabs")}
        </button>
      ))}
    </div>
  );
}
