/* FailOnSelector — the agent's "Fail CI on" choice as pressed buttons; `any` (set on the
   Config tab) leaves every button unpressed and shows a note. Saves on change. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { CiFailOn } from "@devdigest/shared";
import { failOnPressed } from "../../helpers";
import { s } from "./styles";

export function FailOnSelector({
  value,
  options,
  disabled,
  onChange,
}: {
  value: CiFailOn;
  options: readonly { value: Exclude<CiFailOn, "any"> }[];
  disabled: boolean;
  onChange: (v: Exclude<CiFailOn, "any">) => void;
}) {
  const t = useTranslations("ci.ciTab.failOn");
  return (
    <div style={s.wrap}>
      <span id="ci-fail-on-label" style={s.label}>
        {t("label")}
      </span>
      <div role="group" aria-labelledby="ci-fail-on-label" style={s.group}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={failOnPressed(value, o.value)}
            disabled={disabled}
            style={s.option(failOnPressed(value, o.value))}
            onClick={() => onChange(o.value)}
          >
            {t(o.value)}
          </button>
        ))}
      </div>
      {value === "any" && <span style={s.note}>{t("any")}</span>}
    </div>
  );
}
