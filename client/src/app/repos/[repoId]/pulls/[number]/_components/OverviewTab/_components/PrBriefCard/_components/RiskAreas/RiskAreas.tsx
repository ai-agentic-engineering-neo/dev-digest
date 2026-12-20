/* RiskAreas — the brief's risks as pills: the kind icon coloured by severity,
   the title and the first file reference (a click opens it in Files changed),
   and a chevron that shows the explanation below the row. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, SEV } from "@devdigest/ui";
import type { PrBrief } from "@devdigest/shared";
import { RISK_KIND_ICON, RISK_SEVERITY_SEV } from "../../constants";
import { contentKeys, openLabel, parseRiskRef } from "../../helpers";
import { chevronFor, iconFor, pillFor, s } from "./styles";

interface RiskAreasProps {
  risks: PrBrief["risks"];
  onOpenFile: (file: string, line: number | null) => void;
}

export function RiskAreas({ risks, onOpenFile }: RiskAreasProps) {
  const t = useTranslations("brief");
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(new Set());
  const toggle = (k: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(k)) next.add(k);
      return next;
    });
  const keys = contentKeys(risks.map((r) => `${r.kind}:${r.title}`));
  return (
    <div style={s.block}>
      <h3 style={s.heading}>
        <Icon.AlertTriangle size={14} />
        {t("card.risks")}
      </h3>
      {risks.length === 0 ? (
        <span style={s.muted}>{t("noRisks")}</span>
      ) : (
        <ul style={s.pills}>
          {risks.map((risk, i) => {
            const key = keys[i]!;
            const ref = risk.file_refs[0];
            const target = ref ? parseRiskRef(ref) : null;
            const sev = SEV[RISK_SEVERITY_SEV[risk.severity]];
            const KindIcon = Icon[RISK_KIND_ICON[risk.kind] ?? "Info"];
            const open = expanded.has(key);
            const label = (
              <>
                <span style={s.title}>
                  <span style={iconFor(sev.c)}>
                    <KindIcon size={13} aria-label={t(`kind.${risk.kind}`)} />
                    <span style={s.srOnly}>{t(`severity.${risk.severity}`)}</span>
                  </span>
                  {risk.title}
                </span>
                {ref && (
                  <span className="mono" style={s.ref}>
                    {ref}
                  </span>
                )}
              </>
            );
            const { key: openKey, values } = openLabel(target?.file ?? "", target?.line ?? null);
            return (
              <li key={key} style={s.item}>
                <div style={pillFor(open, sev.c)}>
                  {target ? (
                    <button
                      type="button"
                      style={s.jump}
                      aria-label={t(openKey, values)}
                      onClick={() => onOpenFile(target.file, target.line)}
                    >
                      {label}
                    </button>
                  ) : (
                    <div style={s.jump}>{label}</div>
                  )}
                  <button
                    type="button"
                    style={s.expand}
                    aria-expanded={open}
                    aria-label={`${risk.title}: ${t(open ? "card.collapse" : "card.expand")}`}
                    onClick={() => toggle(key)}
                  >
                    <span style={chevronFor(open)}>
                      <Icon.ChevronDown size={14} />
                    </span>
                  </button>
                </div>
                {open && <p style={s.explanation}>{risk.explanation}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
