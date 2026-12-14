/* FailCiOnControl — segmented control for the agent's `ci_fail_on` (critical | warning | never). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { CiFailOn } from "@devdigest/shared";
import { FAIL_ON_SEGMENTS, failOnSegment, type FailOnSegment } from "../../helpers";

export function FailCiOnControl({
  value,
  disabled,
  onChange,
}: {
  value: CiFailOn;
  disabled?: boolean;
  onChange: (next: FailOnSegment) => void;
}) {
  const t = useTranslations("ci.ciTab");
  const selected = failOnSegment(value);
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: 10,
        padding: 16,
        background: "var(--bg-surface)",
        display: "grid",
        gap: 10,
      }}
    >
      <div style={{ fontWeight: 600 }}>{t("failOnTitle")}</div>
      <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>{t("failOnBody")}</div>
      <div role="group" aria-label={t("failOnTitle")} style={{ display: "inline-flex", gap: 0 }}>
        {FAIL_ON_SEGMENTS.map((seg) => (
          <button
            key={seg}
            type="button"
            aria-pressed={selected === seg}
            disabled={disabled}
            onClick={() => onChange(seg)}
            style={{
              padding: "6px 14px",
              fontSize: 13,
              border: "1px solid var(--border-strong)",
              background: selected === seg ? "var(--accent)" : "var(--bg-elevated)",
              color: selected === seg ? "#fff" : "var(--text-primary)",
            }}
          >
            {t(`failOn.${seg}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
