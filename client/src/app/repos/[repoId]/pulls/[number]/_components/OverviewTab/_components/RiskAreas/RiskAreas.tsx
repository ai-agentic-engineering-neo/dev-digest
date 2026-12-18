/* Risk areas: plain-text titles/explanations (untrusted), first ref inline,
   expand to see the explanation and every ref. */
"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import type { BriefRisk } from "@devdigest/shared";
import { EVIDENCE_COLOR, RISK_ICON } from "../IntentCard/constants";
import { BriefRef } from "../BriefRef";

export interface RiskAreasProps {
  risks: readonly BriefRisk[];
  repoFullName: string;
  onNavigateRef: (href: string) => void;
}

const SEVERITY_COLOR = { high: "var(--danger, #e5484d)", medium: EVIDENCE_COLOR.medium, low: EVIDENCE_COLOR.low } as const;

function RiskRow({ risk, repoFullName, onNavigateRef }: { risk: BriefRisk; repoFullName: string; onNavigateRef: (href: string) => void }) {
  const t = useTranslations("prReview.overview.brief");
  const [open, setOpen] = useState(false);
  const [first] = risk.refs;
  const KindIcon = Icon[RISK_ICON[risk.kind]];
  const ToggleIcon = open ? Icon.ChevronDown : Icon.ChevronRight;
  return (
    <li style={{ listStyle: "none", padding: "10px 0", borderTop: "1px solid var(--border)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <KindIcon size={14} aria-hidden />
        <span style={{ fontSize: 13.5, fontWeight: 600 }}>{risk.title}</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: SEVERITY_COLOR[risk.severity] }}>{t(`severity.${risk.severity}`)}</span>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t(`riskBasis.${risk.basis}`)}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-label={risk.title}
          onClick={() => setOpen((v) => !v)}
          style={{ marginLeft: "auto", background: "none", border: "none", cursor: "pointer", color: "var(--text-muted)" }}
        >
          <ToggleIcon size={14} aria-hidden />
        </button>
      </div>
      {first && !open && (
        <div style={{ marginTop: 4, paddingLeft: 24 }}>
          <BriefRef fileRef={first} repoFullName={repoFullName} onNavigateRef={onNavigateRef} />
        </div>
      )}
      {open && (
        <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          {risk.explanation && <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>{risk.explanation}</p>}
          {risk.refs.map((r, i) => (
            <div key={`${r.path}:${r.start_line}:${i}`}>
              <BriefRef fileRef={r} repoFullName={repoFullName} onNavigateRef={onNavigateRef} />
            </div>
          ))}
        </div>
      )}
    </li>
  );
}

export function RiskAreas({ risks, repoFullName, onNavigateRef }: RiskAreasProps) {
  const t = useTranslations("prReview.overview.brief");
  return (
    <section>
      <h3 style={{ margin: "0 0 6px", fontSize: 12, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase" }}>{t("riskAreas")}</h3>
      {risks.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>{t("noRisks")}</p>
      ) : (
        <ul style={{ margin: 0, padding: 0 }}>
          {risks.map((r, i) => (
            <RiskRow key={`${r.title}:${i}`} risk={r} repoFullName={repoFullName} onNavigateRef={onNavigateRef} />
          ))}
        </ul>
      )}
    </section>
  );
}
