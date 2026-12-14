"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { PrMeta } from "@devdigest/shared";
import { s } from "../../styles";

export function PrSelect({
  pulls,
  value,
  onChange,
}: {
  pulls: PrMeta[];
  value: string;
  onChange: (prId: string) => void;
}) {
  const t = useTranslations("runs");
  return (
    <div style={s.field}>
      <label htmlFor="multi-agent-pr" style={s.label}>
        {t("configure.prLabel")}
      </label>
      <select
        id="multi-agent-pr"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={s.select}
      >
        <option value="">{t("configure.prPlaceholder")}</option>
        {pulls.map((p) =>
          p.id ? (
            <option key={p.id} value={p.id}>
              {t("configure.prOption", { number: p.number, title: p.title })}
            </option>
          ) : null,
        )}
      </select>
    </div>
  );
}
