/* ConfigureStep — step 3: pull_request activity types and how results are posted. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Checkbox } from "@devdigest/ui";
import type { CiPostAs, CiTrigger } from "@devdigest/shared";
import { POST_AS, TRIGGERS } from "../../constants";

export function ConfigureStep({
  triggers,
  postAs,
  onTriggers,
  onPostAs,
}: {
  triggers: CiTrigger[];
  postAs: CiPostAs;
  onTriggers: (next: CiTrigger[]) => void;
  onPostAs: (next: CiPostAs) => void;
}) {
  const t = useTranslations("ci.exportWizard");
  const toggle = (tr: CiTrigger, on: boolean) =>
    onTriggers(TRIGGERS.filter((x) => (x === tr ? on : triggers.includes(x))));
  const label: React.CSSProperties = { fontSize: 13, fontWeight: 600, marginBottom: 8 };
  return (
    <div style={{ display: "grid", gap: 22 }}>
      <div>
        <div style={label}>{t("triggerLabel")}</div>
        <div style={{ display: "grid", gap: 8 }}>
          {TRIGGERS.map((tr) => (
            <Checkbox key={tr} checked={triggers.includes(tr)} onChange={(v) => toggle(tr, v)} label={t(`triggers.${tr}`)} />
          ))}
        </div>
        {triggers.length === 0 && (
          <div role="alert" style={{ fontSize: 12.5, color: "var(--danger, #e5484d)", marginTop: 8 }}>
            {t("triggersRequired")}
          </div>
        )}
      </div>
      <div role="radiogroup" aria-label={t("postResultsLabel")}>
        <div style={label}>{t("postResultsLabel")}</div>
        <div style={{ display: "grid", gap: 8 }}>
          {POST_AS.map((p) => (
            <label key={p.value} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14 }}>
              <input type="radio" name="post-as" checked={postAs === p.value} onChange={() => onPostAs(p.value)} />
              {t(`postAs.${p.value}`)}
              {p.recommended && <Badge color="var(--ok)">{t("recommended")}</Badge>}
            </label>
          ))}
        </div>
      </div>
      <div
        style={{
          fontSize: 13,
          padding: 12,
          borderRadius: 8,
          background: "var(--bg-surface)",
          border: "1px solid var(--border)",
          color: "var(--text-secondary)",
        }}
      >
        {t("blockMergeInfo")}
      </div>
    </div>
  );
}
